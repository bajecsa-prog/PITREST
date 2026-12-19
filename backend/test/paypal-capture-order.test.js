const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/paypal-capture-order");
const db = require("../lib/db");

function responseRecorder() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; }
  };
}

function request(body, origin = "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app", method = "POST") {
  return { method, headers: { origin }, body };
}

const originalFetch = global.fetch;
const originalEnv = Object.fromEntries([
  "PAYPAL_SANDBOX_ENABLED", "PAYPAL_SANDBOX_CLIENT_ID", "PAYPAL_SANDBOX_CLIENT_SECRET"
].map(key => [key, process.env[key]]));
const originalQuery = db.query;
const originalConnect = db.connect;

function configureSandbox() {
  process.env.PAYPAL_SANDBOX_ENABLED = "true";
  process.env.PAYPAL_SANDBOX_CLIENT_ID = "test-client-id";
  process.env.PAYPAL_SANDBOX_CLIENT_SECRET = "test-client-secret";
}

test.afterEach(() => {
  global.fetch = originalFetch;
  db.query = originalQuery;
  db.connect = originalConnect;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("rejects malformed order IDs before accessing PayPal or Neon", async () => {
  let called = false;
  global.fetch = async () => { called = true; throw new Error("unexpected"); };
  db.query = async () => { called = true; throw new Error("unexpected"); };
  const res = responseRecorder();
  await handler(request({ orderId: "bad" }), res);
  assert.equal(res.statusCode, 400);
  assert.equal(called, false);
});

test("returns an already-recorded sandbox capture without capturing again", async () => {
  const previous = process.env.PAYPAL_SANDBOX_ENABLED;
  db.query = async () => ({
    rows: [{
      id: 7, sku: "CJMY200580801AZ", quantity: 1, currency: "USD",
      amount: "17.99", payment_status: "completed", paypal_capture_id: "CAPTURE123"
    }]
  });
  let called = false;
  global.fetch = async () => { called = true; throw new Error("unexpected"); };
  const res = responseRecorder();
  await handler(request({ orderId: "5O190127TN364715T" }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.captureId, "CAPTURE123");
  assert.equal(res.body.sandbox, true);
  assert.equal(called, false);
  if (previous === undefined) delete process.env.PAYPAL_SANDBOX_ENABLED;
});

test("rejects the public storefront origin before accessing PayPal or Neon", async () => {
  let called = false;
  global.fetch = async () => { called = true; throw new Error("unexpected"); };
  db.query = async () => { called = true; throw new Error("unexpected"); };
  const res = responseRecorder();
  await handler(request({ orderId: "5O190127TN364715T" }, "https://bajecsa-prog.github.io"), res);
  assert.equal(res.statusCode, 403);
  assert.equal(called, false);
});

test("validates the PayPal order and persists a completed sandbox capture", async () => {
  configureSandbox();
  const calls = [];
  global.fetch = async (url, options = {}) => {
    const target = String(url);
    calls.push({ url: target, options });
    if (target.endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "sandbox-token", expires_in: 300 }) };
    }
    if (target.endsWith("/v2/checkout/orders/5O190127TN364715T")) {
      return {
        ok: true,
        json: async () => ({
          id: "5O190127TN364715T",
          status: "APPROVED",
          intent: "CAPTURE",
          purchase_units: [{
            reference_id: "petease-roller",
            custom_id: "PETEASE-SANDBOX-ROLLER",
            amount: { currency_code: "USD", value: "35.98" },
            shipping: {
              name: { full_name: "Test Buyer" },
              address: { address_line_1: "1 Main St", admin_area_2: "Austin", admin_area_1: "TX", postal_code: "78701", country_code: "US" }
            },
            items: [{
              sku: "CJMY200580801AZ",
              quantity: "2",
              unit_amount: { currency_code: "USD", value: "17.99" }
            }]
          }]
        })
      };
    }
    if (target.endsWith("/v2/checkout/orders/5O190127TN364715T/capture")) {
      return {
        ok: true,
        json: async () => ({
          status: "COMPLETED",
          purchase_units: [{
            payments: {
              captures: [{
                id: "CAPTURE123",
                status: "COMPLETED",
                amount: { currency_code: "USD", value: "35.98" }
              }]
            }
          }]
        })
      };
    }
    throw new Error("unexpected PayPal URL");
  };

  db.query = async () => ({
    rows: [{
      id: 7, sku: "CJMY200580801AZ", quantity: 2, currency: "USD",
      amount: "35.98", payment_status: "created", paypal_capture_id: null
    }]
  });
  const statements = [];
  db.connect = async () => ({
    async query(sql, values) {
      statements.push({ sql, values });
      if (sql.includes("RETURNING id")) return { rows: [{ id: 7 }] };
      return { rows: [] };
    },
    release() {}
  });

  const res = responseRecorder();
  await handler(request({ orderId: "5O190127TN364715T" }), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, "COMPLETED");
  assert.equal(res.body.captureId, "CAPTURE123");
  assert.equal(res.body.sandbox, true);
  assert.ok(calls.some(call => call.url.endsWith("/capture")));
  const update = statements.find(item => item.sql.includes("UPDATE petease_sandbox_orders"));
  assert.ok(update);
  assert.match(update.sql, /payment_status IN \('created', 'approved', 'completed'\)/);
  assert.doesNotMatch(update.sql, /payment_status <> 'completed'/);
  assert.ok(statements.some(item => item.sql.includes("INSERT INTO petease_sandbox_order_events")));
  assert.ok(statements.some(item => item.sql === "COMMIT"));
});

test("rejects a PayPal order whose amount does not match the stored order", async () => {
  configureSandbox();
  global.fetch = async url => {
    const target = String(url);
    if (target.endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "sandbox-token", expires_in: 300 }) };
    }
    return {
      ok: true,
      json: async () => ({
        status: "APPROVED",
        intent: "CAPTURE",
        purchase_units: [{
          reference_id: "petease-roller",
          custom_id: "PETEASE-SANDBOX-ROLLER",
          amount: { currency_code: "USD", value: "1.00" },
          items: [{
            sku: "CJMY200580801AZ",
            quantity: "1",
            unit_amount: { currency_code: "USD", value: "17.99" }
          }]
        }]
      })
    };
  };
  db.query = async () => ({
    rows: [{
      id: 8, sku: "CJMY200580801AZ", quantity: 1, currency: "USD",
      amount: "17.99", payment_status: "created", paypal_capture_id: null
    }]
  });
  const res = responseRecorder();
  await handler(request({ orderId: "5O190127TN364715T" }), res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, "PAYPAL_ORDER_VALIDATION_FAILED");
});


test("refuses to recapture an already-refunded Sandbox order", async () => {
  db.query = async () => ({
    rows: [{
      id: 9, sku: "CJMY200580801AZ", quantity: 1, currency: "USD",
      amount: "17.99", payment_status: "refunded", paypal_capture_id: "CAPTURE-REFUNDED"
    }]
  });
  let paypalCalled = false;
  global.fetch = async () => {
    paypalCalled = true;
    throw new Error("unexpected PayPal request");
  };
  const res = responseRecorder();
  await handler(request({ orderId: "5O190127TN364715T" }), res);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.status, "REFUNDED");
  assert.equal(res.body.error, "SANDBOX_ORDER_ALREADY_REFUNDED");
  assert.equal(paypalCalled, false);
});

test("refuses to capture an approved order without a valid shipping address", async () => {
  configureSandbox();
  const calls = [];
  db.query = async () => ({ rows: [{ id: 9, sku: "CJMY200580801AZ", quantity: 1, currency: "USD", amount: "17.99", payment_status: "created", paypal_capture_id: null }] });
  global.fetch = async (url) => {
    const target = String(url);
    calls.push(target);
    if (target.endsWith("/v1/oauth2/token")) return { ok: true, json: async () => ({ access_token: "t", expires_in: 300 }) };
    return { ok: true, json: async () => ({
      id: "5O190127TN364715T", status: "APPROVED", intent: "CAPTURE",
      purchase_units: [{ reference_id: "petease-roller", custom_id: "PETEASE-SANDBOX-ROLLER",
        amount: { currency_code: "USD", value: "17.99" },
        items: [{ sku: "CJMY200580801AZ", quantity: "1", unit_amount: { currency_code: "USD", value: "17.99" } }] }]
    }) };
  };
  const res = responseRecorder();
  await handler(request({ orderId: "5O190127TN364715T" }), res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, "SHIPPING_ADDRESS_INVALID");
  assert.equal(calls.some(c => c.endsWith("/capture")), false);
});
