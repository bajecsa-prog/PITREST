const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/paypal-create-order");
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
const originalConnect = db.connect;

function configureSandbox() {
  process.env.PAYPAL_SANDBOX_ENABLED = "true";
  process.env.PAYPAL_SANDBOX_CLIENT_ID = "test-client-id";
  process.env.PAYPAL_SANDBOX_CLIENT_SECRET = "test-client-secret";
}

test.afterEach(() => {
  global.fetch = originalFetch;
  db.connect = originalConnect;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("rejects non-POST methods", async () => {
  const res = responseRecorder();
  await handler(request({ quantity: 1 }, undefined, "GET"), res);
  assert.equal(res.statusCode, 405);
});

test("rejects the public storefront and other unapproved origins before calling PayPal", async () => {
  let called = false;
  global.fetch = async () => { called = true; throw new Error("unexpected"); };
  for (const origin of ["https://bajecsa-prog.github.io", "https://evil.example"]) {
    const res = responseRecorder();
    await handler(request({ quantity: 1 }, origin), res);
    assert.equal(res.statusCode, 403);
  }
  assert.equal(called, false);
});

test("rejects invalid quantities before calling PayPal", async () => {
  configureSandbox();
  let called = false;
  global.fetch = async () => { called = true; throw new Error("unexpected"); };
  const res = responseRecorder();
  await handler(request({ quantity: 11 }), res);
  assert.equal(res.statusCode, 400);
  assert.equal(called, false);
});

test("stores a fixed-price sandbox order before returning its ID", async () => {
  configureSandbox();
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "sandbox-token", expires_in: 300 }) };
    }
    return {
      ok: true,
      json: async () => ({ id: "5O190127TN364715T" })
    };
  };

  const statements = [];
  db.connect = async () => ({
    async query(sql, values) {
      statements.push({ sql, values });
      if (sql.includes("RETURNING id")) return { rows: [{ id: 42 }] };
      return { rows: [] };
    },
    release() {}
  });

  const res = responseRecorder();
  await handler(request({ quantity: 2 }), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.orderId, "5O190127TN364715T");
  assert.equal(res.body.sandbox, true);
  assert.ok(calls.some(call => call.url.endsWith("/v2/checkout/orders")));
  const insert = statements.find(item => item.sql.includes("INSERT INTO petease_sandbox_orders"));
  assert.ok(insert);
  assert.deepEqual(insert.values, ["5O190127TN364715T", 2, "35.98"]);
  assert.ok(statements.some(item => item.sql === "COMMIT"));
  assert.equal(res.headers["Cache-Control"], "no-store");
});

test("does not return a PayPal order ID if Neon persistence fails", async () => {
  configureSandbox();
  global.fetch = async url => {
    if (String(url).endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "sandbox-token", expires_in: 300 }) };
    }
    return { ok: true, json: async () => ({ id: "5O190127TN364715T" }) };
  };
  db.connect = async () => ({
    async query(sql) {
      if (sql === "BEGIN") return { rows: [] };
      if (sql.includes("INSERT INTO petease_sandbox_orders")) throw new Error("database unavailable");
      return { rows: [] };
    },
    release() {}
  });

  const res = responseRecorder();
  await handler(request({ quantity: 1 }), res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.orderId, undefined);
  assert.equal(res.body.ok, false);
});
