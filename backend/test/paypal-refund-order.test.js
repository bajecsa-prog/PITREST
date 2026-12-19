const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/paypal-refund-order");
const db = require("../lib/db");

function responseRecorder() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

function request(body, options = {}) {
  return {
    method: options.method || "POST",
    headers: {
      ...(options.origin ? { origin: options.origin } : {}),
      ...(options.authorization ? { authorization: options.authorization } : {})
    },
    body
  };
}

const originalFetch = global.fetch;
const envKeys = [
  "PAYPAL_SANDBOX_ENABLED",
  "PAYPAL_SANDBOX_REFUNDS_ENABLED",
  "PAYPAL_SANDBOX_CLIENT_ID",
  "PAYPAL_SANDBOX_CLIENT_SECRET",
  "PETEASE_ADMIN_TOKEN"
];
const originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
const originalQuery = db.query;
const originalConnect = db.connect;
const ADMIN_TOKEN = "a".repeat(40);
const ORDER_ID = "5O190127TN364715T";
const CAPTURE_ID = "CAPTURE12345";

function configure() {
  process.env.PAYPAL_SANDBOX_ENABLED = "true";
  process.env.PAYPAL_SANDBOX_REFUNDS_ENABLED = "true";
  process.env.PAYPAL_SANDBOX_CLIENT_ID = "sandbox-client";
  process.env.PAYPAL_SANDBOX_CLIENT_SECRET = "sandbox-secret";
  process.env.PETEASE_ADMIN_TOKEN = ADMIN_TOKEN;
}

function savedOrder(status = "completed") {
  return {
    id: 9,
    sku: "CJMY200580801AZ",
    quantity: 2,
    currency: "USD",
    amount: "35.98",
    payment_status: status,
    paypal_capture_id: CAPTURE_ID
  };
}

test.afterEach(() => {
  global.fetch = originalFetch;
  db.query = originalQuery;
  db.connect = originalConnect;
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

test("rejects non-POST methods", async () => {
  const res = responseRecorder();
  await handler(request({ orderId: ORDER_ID }, { method: "GET" }), res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, "POST");
});

test("rejects missing or incorrect admin credentials before database or PayPal access", async () => {
  configure();
  let called = false;
  db.query = async () => { called = true; throw new Error("unexpected"); };
  global.fetch = async () => { called = true; throw new Error("unexpected"); };
  for (const authorization of [undefined, "Bearer wrong-token"]) {
    const res = responseRecorder();
    await handler(request({ orderId: ORDER_ID }, { authorization }), res);
    assert.equal(res.statusCode, 401);
  }
  assert.equal(called, false);
});

test("rejects browser-origin requests even when an admin token is supplied", async () => {
  configure();
  let called = false;
  db.query = async () => { called = true; throw new Error("unexpected"); };
  global.fetch = async () => { called = true; throw new Error("unexpected"); };
  const res = responseRecorder();
  await handler(request({ orderId: ORDER_ID }, {
    origin: "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app",
    authorization: "Bearer " + ADMIN_TOKEN
  }), res);
  assert.equal(res.statusCode, 403);
  assert.equal(called, false);
});

test("requires the separate Sandbox refund enable switch", async () => {
  configure();
  delete process.env.PAYPAL_SANDBOX_REFUNDS_ENABLED;
  let called = false;
  db.query = async () => { called = true; throw new Error("unexpected"); };
  global.fetch = async () => { called = true; throw new Error("unexpected"); };
  const res = responseRecorder();
  await handler(request({ orderId: ORDER_ID }, { authorization: "Bearer " + ADMIN_TOKEN }), res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.error, "SANDBOX_REFUNDS_NOT_CONFIGURED");
  assert.equal(called, false);
});

test("refuses to refund an order that is not completed", async () => {
  configure();
  db.query = async () => ({ rows: [savedOrder("created")] });
  let called = false;
  global.fetch = async () => { called = true; throw new Error("unexpected"); };
  const res = responseRecorder();
  await handler(request({ orderId: ORDER_ID }, { authorization: "Bearer " + ADMIN_TOKEN }), res);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.error, "ORDER_NOT_REFUNDABLE");
  assert.equal(called, false);
});

test("refunds only the full stored amount in PayPal Sandbox and records the result", async () => {
  configure();
  db.query = async () => ({ rows: [savedOrder()] });
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "sandbox-token", expires_in: 300 }) };
    }
    return {
      ok: true,
      status: 201,
      json: async () => ({
        id: "REFUND12345",
        status: "COMPLETED",
        amount: { currency_code: "USD", value: "35.98" }
      })
    };
  };

  const statements = [];
  db.connect = async () => ({
    async query(sql, values) {
      statements.push({ sql, values });
      return { rows: [] };
    },
    release() {}
  });

  const res = responseRecorder();
  await handler(request({ orderId: ORDER_ID }, { authorization: "Bearer " + ADMIN_TOKEN }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, "REFUNDED");
  assert.equal(res.body.refundId, "REFUND12345");
  const refundCall = calls.find(call => call.url.includes("/v2/payments/captures/"));
  assert.ok(refundCall);
  assert.match(refundCall.url, /api-m\.sandbox\.paypal\.com/);
  assert.equal(refundCall.options.method, "POST");
  assert.equal(refundCall.options.body, "{}");
  assert.equal(refundCall.options.headers["PayPal-Request-Id"], "petease-refund-" + CAPTURE_ID);
  assert.equal(refundCall.options.headers.Prefer, "return=representation");
  assert.ok(statements.some(item => item.sql.includes("SET payment_status = 'refunded'")));
  assert.ok(statements.some(item => item.sql.includes("INSERT INTO petease_sandbox_order_events")));
  assert.ok(statements.some(item => item.sql === "COMMIT"));
  assert.equal(res.headers["Cache-Control"], "no-store");
});

test("returns an already-recorded refund without calling PayPal again", async () => {
  configure();
  db.query = async sql => sql.includes("SELECT summary")
    ? { rows: [{ refund_id: "REFUND12345" }] }
    : { rows: [{ ...savedOrder("refunded") }] };
  let called = false;
  global.fetch = async () => { called = true; throw new Error("unexpected"); };
  const res = responseRecorder();
  await handler(request({ orderId: ORDER_ID }, { authorization: "Bearer " + ADMIN_TOKEN }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.alreadyRefunded, true);
  assert.equal(res.body.refundId, "REFUND12345");
  assert.equal(called, false);
});

test("records pending provider refunds without marking the order refunded", async () => {
  configure();
  db.query = async () => ({ rows: [savedOrder()] });
  global.fetch = async url => {
    if (String(url).endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "sandbox-token", expires_in: 300 }) };
    }
    return {
      ok: true,
      status: 201,
      json: async () => ({
        id: "REFUND-PENDING-1",
        status: "PENDING",
        amount: { currency_code: "USD", value: "35.98" }
      })
    };
  };
  const statements = [];
  db.connect = async () => ({
    async query(sql, values) { statements.push({ sql, values }); return { rows: [] }; },
    release() {}
  });

  const res = responseRecorder();
  await handler(request({ orderId: ORDER_ID }, { authorization: "Bearer " + ADMIN_TOKEN }), res);
  assert.equal(res.statusCode, 202);
  assert.equal(res.body.status, "PENDING");
  assert.equal(statements.some(item => item.sql.includes("SET payment_status = 'refunded'")), false);
  assert.ok(statements.some(item => item.values?.[2] === "sandbox.payment.refund_pending"));
  assert.ok(statements.some(item => item.sql === "COMMIT"));
});
