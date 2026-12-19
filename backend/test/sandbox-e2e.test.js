// Offline end-to-end: create -> approve -> capture -> webhook, with in-memory Neon and PayPal fakes.
const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const db = require("../lib/db");
const create = require("../api/paypal-create-order");
const capture = require("../api/paypal-capture-order");
const webhook = require("../api/paypal-webhook");

const ORIGIN = "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app";
const OID = "5O190127TN364715T", CAP = "CAPTURE1234567890";
const ENV = ["PAYPAL_SANDBOX_ENABLED", "PAYPAL_SANDBOX_CLIENT_ID", "PAYPAL_SANDBOX_CLIENT_SECRET", "PAYPAL_SANDBOX_WEBHOOK_ID"];
const saved = { fetch: global.fetch, query: db.query, connect: db.connect, env: Object.fromEntries(ENV.map(k => [k, process.env[k]])) };

function res() {
  return { headers: {}, statusCode: null, body: null,
    setHeader(k, v) { this.headers[k] = v; return this; }, status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; }, end() { return this; } };
}

function setup({ address = true } = {}) {
  ENV.forEach(k => process.env[k] = k.endsWith("ENABLED") ? "true" : "test-" + k);
  const st = { orders: [], events: [], addresses: [], paypalOrder: null, captured: false, createBody: null, captureCalls: 0 };
  const run = async (sql, p = []) => {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK)/.test(sql)) return { rows: [] };
    if (/INSERT INTO petease_sandbox_orders\b/.test(sql)) {
      if (st.orders.some(o => o.paypal_order_id === p[0])) return { rows: [] };
      const o = { id: st.orders.length + 1, paypal_order_id: p[0], sku: "CJMY200580801AZ", quantity: p[1], currency: "USD", amount: p[2], payment_status: "created", paypal_capture_id: null };
      st.orders.push(o); return { rows: [{ id: o.id }] };
    }
    if (/FROM petease_sandbox_orders WHERE paypal_order_id/.test(sql)) return { rows: st.orders.filter(o => o.paypal_order_id === p[0]) };
    if (/UPDATE petease_sandbox_orders/.test(sql)) {
      const o = /WHERE id = \$1/.test(sql) ? st.orders.find(x => x.id === p[0]) : st.orders.find(x => x.paypal_order_id === p[0]);
      if (!o || !["created", "approved", "completed"].includes(o.payment_status)) return { rows: [] };
      o.payment_status = "completed"; o.paypal_capture_id = p[1]; return { rows: [{ id: o.id }] };
    }
    if (/INSERT INTO petease_sandbox_order_events/.test(sql)) {
      if (p[1] && st.events.some(e => e.provider_event_id === p[1])) return { rows: [] };
      st.events.push({ order_id: p[0], provider_event_id: p[1], summary: sql.includes("'sandbox.order.created'") ? p[2] : p[3] || p[2] }); return { rows: [] };
    }
    if (/INSERT INTO petease_sandbox_order_addresses/.test(sql)) {
      if (!st.addresses.some(a => a.order_id === p[0])) st.addresses.push({ order_id: p[0], city: p[4], state: p[5], email: p[8] });
      return { rows: [] };
    }
    throw new Error("unexpected SQL: " + sql.slice(0, 60));
  };
  db.query = run;
  db.connect = async () => ({ query: run, release() {} });
  global.fetch = async (url, o = {}) => {
    const u = String(url), json = b => ({ ok: true, json: async () => b });
    if (u.endsWith("/oauth2/token")) return json({ access_token: "t", expires_in: 300 });
    if (u.endsWith("/verify-webhook-signature")) return json({ verification_status: "SUCCESS" });
    if (u.endsWith("/v2/checkout/orders") && o.method === "POST") {
      st.createBody = JSON.parse(o.body);
      st.paypalOrder = { id: OID, intent: "CAPTURE", status: "APPROVED", payer: { email_address: "Buyer@Example.com" }, purchase_units: [{ ...st.createBody.purchase_units[0],
        ...(address ? { shipping: { name: { full_name: "Test Buyer" }, address: { address_line_1: "1 Main St", admin_area_2: "Austin", admin_area_1: "TX", postal_code: "78701", country_code: "US" } } } : {}) }] };
      return json({ id: OID });
    }
    if (u.endsWith("/capture")) {
      st.captureCalls++; st.captured = true;
      return json({ status: "COMPLETED", purchase_units: [{ payments: { captures: [{ id: CAP, status: "COMPLETED", amount: st.paypalOrder.purchase_units[0].amount }] } }] });
    }
    if (u.endsWith("/v2/checkout/orders/" + OID)) {
      const unit = st.paypalOrder.purchase_units[0];
      return json({ ...st.paypalOrder, status: st.captured ? "COMPLETED" : "APPROVED",
        purchase_units: [{ ...unit, payments: st.captured ? { captures: [{ id: CAP, status: "COMPLETED", amount: unit.amount }] } : undefined }] });
    }
    throw new Error("unexpected fetch " + u);
  };
  return st;
}
const post = async (h, body) => { const r = res(); await h({ method: "POST", headers: { origin: ORIGIN }, body }, r); return r; };
function hook(id = "WH-1") {
  const raw = JSON.stringify({ id, event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: CAP, status: "COMPLETED", supplementary_data: { related_ids: { order_id: OID } } } });
  const req = Readable.from([Buffer.from(raw)]);
  Object.assign(req, { method: "POST", headers: { "paypal-auth-algo": "a", "paypal-cert-url": "c", "paypal-transmission-id": "i", "paypal-transmission-sig": "s", "paypal-transmission-time": "t" } });
  return req;
}
test.afterEach(() => { global.fetch = saved.fetch; db.query = saved.query; db.connect = saved.connect;
  for (const [k, v] of Object.entries(saved.env)) v === undefined ? delete process.env[k] : process.env[k] = v; });

test("full flow: create -> capture -> duplicate capture -> webhook", async () => {
  const st = setup();
  let r = await post(create, { quantity: 2 });
  assert.equal(r.statusCode, 200);
  assert.equal(st.createBody.payment_source.paypal.experience_context.shipping_preference, "GET_FROM_FILE");
  assert.equal(st.orders[0].payment_status, "created");
  r = await post(capture, { orderId: OID });
  assert.equal(r.statusCode, 200); assert.equal(r.body.captureId, CAP);
  assert.equal(st.orders[0].payment_status, "completed");
  assert.equal(st.addresses.length, 1);
  assert.equal(st.addresses[0].email, "buyer@example.com");
  r = await post(capture, { orderId: OID });
  assert.equal(r.statusCode, 200); assert.equal(st.captureCalls, 1);
  const w = res(); await webhook(hook(), w);
  assert.equal(w.statusCode, 200); assert.equal(w.body.verified, true);
  assert.equal(st.addresses.length, 1);
  const w2 = res(); await webhook(hook(), w2);
  assert.equal(w2.statusCode, 200);
  assert.equal(st.events.filter(e => e.provider_event_id === "WH-1").length, 1);
});

test("webhook arriving before browser capture marks paid and stores address", async () => {
  const st = setup();
  await post(create, { quantity: 1 });
  st.captured = true; // buyer captured on PayPal side; browser call never arrived
  const w = res(); await webhook(hook(), w);
  assert.equal(w.statusCode, 200);
  assert.equal(st.orders[0].payment_status, "completed");
  assert.equal(st.addresses.length, 1);
});

test("capture without shipping address is refused and PayPal is never captured", async () => {
  const st = setup({ address: false });
  await post(create, { quantity: 1 });
  const r = await post(capture, { orderId: OID });
  assert.equal(r.statusCode, 400); assert.equal(r.body.error, "SHIPPING_ADDRESS_INVALID");
  assert.equal(st.captureCalls, 0); assert.equal(st.orders[0].payment_status, "created");
});

test("webhook fails closed when the platform already consumed the body", async () => {
  setup();
  const req = hook(); Object.defineProperty(req, "readableEnded", { value: true }); req.body = { parsed: true };
  const w = res(); await webhook(req, w);
  assert.equal(w.statusCode, 503); assert.equal(w.body.error, "WEBHOOK_RAW_BODY_UNAVAILABLE");
});

test("a CJ failure never turns a verified payment webhook into an error", async () => {
  const st = setup();
  await post(create, { quantity: 1 });
  st.captured = true;
  const saved2 = { en: process.env.CJ_ORDER_SUBMISSION_ENABLED, key: process.env.CJ_API_KEY };
  process.env.CJ_ORDER_SUBMISSION_ENABLED = "true"; process.env.CJ_API_KEY = "test-key";
  try {
    const w = res(); await webhook(hook(), w);
    assert.equal(w.statusCode, 200); assert.equal(w.body.verified, true);
    assert.equal(st.orders[0].payment_status, "completed");
    assert.equal(w.body.cj, "error");
  } finally {
    saved2.en === undefined ? delete process.env.CJ_ORDER_SUBMISSION_ENABLED : process.env.CJ_ORDER_SUBMISSION_ENABLED = saved2.en;
    saved2.key === undefined ? delete process.env.CJ_API_KEY : process.env.CJ_API_KEY = saved2.key;
  }
});
