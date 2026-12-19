const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/cj-order-status");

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

const originalFetch = global.fetch;
const originalEnv = {
  PETEASE_ADMIN_TOKEN: process.env.PETEASE_ADMIN_TOKEN,
  CJ_API_KEY: process.env.CJ_API_KEY
};

test.afterEach(() => {
  global.fetch = originalFetch;
  for (const key of Object.keys(originalEnv)) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

test("rejects requests without the admin token before contacting CJ", async () => {
  process.env.PETEASE_ADMIN_TOKEN = "test-admin-token";
  process.env.CJ_API_KEY = "test-cj-key";
  let calls = 0;
  global.fetch = async () => { calls++; throw new Error("must not call CJ"); };
  const res = responseRecorder();

  await handler({ method: "GET", headers: {}, query: { orderId: "order_123" } }, res);

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error, "UNAUTHORIZED");
  assert.equal(calls, 0);
});

test("rejects invalid methods and order IDs", async () => {
  process.env.PETEASE_ADMIN_TOKEN = "test-admin-token";
  process.env.CJ_API_KEY = "test-cj-key";

  const methodRes = responseRecorder();
  await handler({ method: "POST", headers: { authorization: "Bearer test-admin-token" }, query: {} }, methodRes);
  assert.equal(methodRes.statusCode, 405);

  const idRes = responseRecorder();
  await handler({ method: "GET", headers: { authorization: "Bearer test-admin-token" }, query: { orderId: "../private" } }, idRes);
  assert.equal(idRes.statusCode, 400);
});

test("returns only allowlisted tracking fields and never customer personal data", async () => {
  process.env.PETEASE_ADMIN_TOKEN = "test-admin-token";
  process.env.CJ_API_KEY = "test-cj-key";
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (calls.length === 1) {
      return { ok: true, json: async () => ({ code: 200, data: { accessToken: "temporary-cj-token" } }) };
    }
    return {
      ok: true,
      json: async () => ({
        code: 200,
        data: {
          orderId: "order_123",
          orderNum: "CJ123",
          orderStatus: "SHIPPED",
          subStatus: "IN_TRANSIT",
          logisticName: "Test Carrier",
          trackNumber: "TRACK123",
          trackingProvider: "Carrier",
          trackingUrl: "https://tracking.example/123",
          createDate: "2026-12-16",
          paymentDate: "2026-12-16",
          isSandbox: 1,
          shippingAddress: "PRIVATE ADDRESS",
          phone: "PRIVATE PHONE",
          email: "PRIVATE EMAIL",
          accessToken: "PRIVATE TOKEN"
        }
      })
    };
  };

  const res = responseRecorder();
  await handler({
    method: "GET",
    headers: { authorization: "Bearer test-admin-token" },
    query: { orderId: "order_123" }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.order.trackingNumber, "TRACK123");
  assert.equal(res.body.order.trackingUrl, "https://tracking.example/123");
  const serialized = JSON.stringify(res.body);
  for (const secret of ["PRIVATE ADDRESS", "PRIVATE PHONE", "PRIVATE EMAIL", "PRIVATE TOKEN"]) {
    assert.equal(serialized.includes(secret), false);
  }
  assert.equal(calls.length, 2);
  assert.equal(calls[1].options.headers["CJ-Access-Token"], "temporary-cj-token");
  assert.equal(res.headers["Cache-Control"], "no-store");
});
