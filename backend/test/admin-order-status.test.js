const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/admin-order-status");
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

function request(options = {}) {
  return {
    method: options.method || "GET",
    headers: {
      ...(options.authorization ? { authorization: options.authorization } : {}),
      ...(options.origin ? { origin: options.origin } : {})
    },
    query: options.query || {}
  };
}

const originalToken = process.env.PETEASE_ADMIN_TOKEN;
const originalQuery = db.query;
const ADMIN_TOKEN = "a".repeat(40);
const ORDER_ID = "5O190127TN364715T";

test.afterEach(() => {
  db.query = originalQuery;
  if (originalToken === undefined) delete process.env.PETEASE_ADMIN_TOKEN;
  else process.env.PETEASE_ADMIN_TOKEN = originalToken;
});

test("rejects non-GET methods", async () => {
  process.env.PETEASE_ADMIN_TOKEN = ADMIN_TOKEN;
  const res = responseRecorder();
  await handler(request({ method: "POST", authorization: "Bearer " + ADMIN_TOKEN }), res);
  assert.equal(res.statusCode, 405);
});

test("requires a strong admin token before reading the database", async () => {
  let called = false;
  db.query = async () => { called = true; throw new Error("unexpected"); };
  for (const token of [undefined, "short-token"]) {
    if (token === undefined) delete process.env.PETEASE_ADMIN_TOKEN;
    else process.env.PETEASE_ADMIN_TOKEN = token;
    const res = responseRecorder();
    await handler(request({ authorization: "Bearer " + ADMIN_TOKEN, query: { orderId: ORDER_ID } }), res);
    assert.equal(res.statusCode, 401);
  }
  assert.equal(called, false);
});

test("rejects browser-origin requests", async () => {
  process.env.PETEASE_ADMIN_TOKEN = ADMIN_TOKEN;
  let called = false;
  db.query = async () => { called = true; throw new Error("unexpected"); };
  const res = responseRecorder();
  await handler(request({
    authorization: "Bearer " + ADMIN_TOKEN,
    origin: "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app",
    query: { orderId: ORDER_ID }
  }), res);
  assert.equal(res.statusCode, 403);
  assert.equal(called, false);
});

test("rejects malformed order IDs before querying the database", async () => {
  process.env.PETEASE_ADMIN_TOKEN = ADMIN_TOKEN;
  let called = false;
  db.query = async () => { called = true; throw new Error("unexpected"); };
  const res = responseRecorder();
  await handler(request({ authorization: "Bearer " + ADMIN_TOKEN, query: { orderId: "../private" } }), res);
  assert.equal(res.statusCode, 400);
  assert.equal(called, false);
});

test("returns only the safe sandbox order summary", async () => {
  process.env.PETEASE_ADMIN_TOKEN = ADMIN_TOKEN;
  db.query = async () => ({
    rows: [{
      paypal_order_id: ORDER_ID,
      sku: "CJMY200580801AZ",
      quantity: 2,
      currency: "USD",
      amount: "35.98",
      payment_status: "refunded",
      supplier_status: "not_submitted",
      created_at: "2026-12-17T10:00:00Z",
      updated_at: "2026-12-17T11:00:00Z",
      captured_at: "2026-12-17T10:30:00Z",
      shipping_address: "PRIVATE ADDRESS",
      email: "PRIVATE EMAIL",
      phone: "PRIVATE PHONE",
      paypal_capture_id: "PRIVATE CAPTURE ID"
    }]
  });
  const res = responseRecorder();
  await handler(request({ authorization: "Bearer " + ADMIN_TOKEN, query: { orderId: ORDER_ID } }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.sandbox, true);
  assert.equal(res.body.order.paymentStatus, "refunded");
  assert.equal(res.body.order.amount, "35.98");
  const serialized = JSON.stringify(res.body);
  for (const value of ["PRIVATE ADDRESS", "PRIVATE EMAIL", "PRIVATE PHONE", "PRIVATE CAPTURE ID"]) {
    assert.equal(serialized.includes(value), false);
  }
  assert.equal(res.headers["Cache-Control"], "no-store");
});

test("returns 404 when the sandbox order does not exist", async () => {
  process.env.PETEASE_ADMIN_TOKEN = ADMIN_TOKEN;
  db.query = async () => ({ rows: [] });
  const res = responseRecorder();
  await handler(request({ authorization: "Bearer " + ADMIN_TOKEN, query: { orderId: ORDER_ID } }), res);
  assert.equal(res.statusCode, 404);
});
