// Mocked end-to-end: checkout -> capture -> verified webhook -> CJ. Every external service
// (PayPal, CJ, Neon) is faked; the real handlers and the real CJ client run on top of the fakes.
const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const db = require("../lib/db");
const product = require("../lib/product");
const { ORDER_CREATION_APPROVAL } = require("../lib/cj-client");
const create = require("../api/paypal-create-order");
const capture = require("../api/paypal-capture-order");
const webhook = require("../api/paypal-webhook");
const adminCj = require("../api/admin-cj-submit");

const ORIGIN = "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app";
const OID = "5O190127TN364715T", CAP = "CAPTURE1234567890";
const ENV = ["PAYPAL_SANDBOX_ENABLED", "PAYPAL_SANDBOX_CLIENT_ID", "PAYPAL_SANDBOX_CLIENT_SECRET", "PAYPAL_SANDBOX_WEBHOOK_ID",
  "CJ_ORDER_SUBMISSION_ENABLED", "CJ_ORDER_CREATION_APPROVAL", "CJ_FACTORY_FULFILLMENT_CONFIRMED", "CJ_API_KEY", "CJ_LOGISTIC_NAME", "CJ_ORIGIN", "PETEASE_ADMIN_TOKEN"];
const saved = { fetch: global.fetch, query: db.query, connect: db.connect, env: Object.fromEntries(ENV.map(k => [k, process.env[k]])) };
test.afterEach(() => { global.fetch = saved.fetch; db.query = saved.query; db.connect = saved.connect;
  for (const [k, v] of Object.entries(saved.env)) v === undefined ? delete process.env[k] : process.env[k] = v; });

function world({ cjOrderResults = [] } = {}) {
  Object.assign(process.env, { PAYPAL_SANDBOX_ENABLED: "true", PAYPAL_SANDBOX_CLIENT_ID: "id", PAYPAL_SANDBOX_CLIENT_SECRET: "sec",
    PAYPAL_SANDBOX_WEBHOOK_ID: "wh", CJ_API_KEY: "cj-key", CJ_LOGISTIC_NAME: "CJPacket Ordinary", PETEASE_ADMIN_TOKEN: "admin-token-123" });
  for (const k of ["CJ_ORDER_SUBMISSION_ENABLED", "CJ_ORDER_CREATION_APPROVAL", "CJ_FACTORY_FULFILLMENT_CONFIRMED", "CJ_ORIGIN"]) delete process.env[k];
  const w = { orders: [], events: [], addresses: [], cj: null, paypalOrder: null, captured: false,
    cjCalls: [], cjCreates: [], cjOrderResults: [...cjOrderResults] };
  const run = async (sql, p = []) => {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK)/.test(sql)) return { rows: [] };
    if (/INSERT INTO petease_sandbox_orders\b/.test(sql)) {
      if (w.orders.some(o => o.paypal_order_id === p[0])) return { rows: [] };
      const o = { id: w.orders.length + 1, paypal_order_id: p[0], sku: product.sku, quantity: p[1], currency: "USD", amount: p[2], payment_status: "created", paypal_capture_id: null };
      w.orders.push(o); return { rows: [{ id: o.id }] };
    }
    if (/FROM petease_sandbox_orders WHERE paypal_order_id/.test(sql)) return { rows: w.orders.filter(o => o.paypal_order_id === p[0]) };
    if (/UPDATE petease_sandbox_orders/.test(sql)) {
      const o = /WHERE id = \$1/.test(sql) ? w.orders.find(x => x.id === p[0]) : w.orders.find(x => x.paypal_order_id === p[0]);
      if (!o || !["created", "approved", "completed"].includes(o.payment_status)) return { rows: [] };
      o.payment_status = "completed"; o.paypal_capture_id = p[1]; return { rows: [{ id: o.id }] };
    }
    if (/INSERT INTO petease_sandbox_order_events/.test(sql)) {
      if (w.events.some(e => e.id === p[1])) return { rows: [] };
      w.events.push({ id: p[1], order_id: p[0] }); return { rows: [] };
    }
    if (/INSERT INTO petease_sandbox_order_addresses/.test(sql)) {
      if (!w.addresses.some(a => a.order_id === p[0])) w.addresses.push({ order_id: p[0], full_name: p[1], line1: p[2], line2: p[3], city: p[4], state: p[5], postal_code: p[6], country_code: p[7], email: p[8] });
      return { rows: [] };
    }
    if (/FROM petease_sandbox_orders o\s+LEFT JOIN/.test(sql)) {
      const o = w.orders.find(x => x.paypal_order_id === p[0]); if (!o) return { rows: [] };
      return { rows: [{ ...o, ...(w.addresses.find(a => a.order_id === o.id) || {}) }] };
    }
    if (/INSERT INTO petease_sandbox_cj_orders/.test(sql)) {
      if (w.cj) return { rows: [] };
      w.cj = { order_id: p[0], cj_order_number: p[1], status: "pending", attempts: 1, cj_order_id: null }; return { rows: [{ id: 1, attempts: 1 }] };
    }
    if (/UPDATE petease_sandbox_cj_orders SET status='pending'/.test(sql)) {
      const c = w.cj, manual = p[2];
      if (!c || !(["failed", "blocked"].includes(c.status) || (manual && c.status === "dry_run")) || !(c.attempts < p[1] || manual)) return { rows: [] };
      c.status = "pending"; c.attempts++; return { rows: [{ id: 1, attempts: c.attempts }] };
    }
    if (/SELECT status, cj_order_id, attempts FROM petease_sandbox_cj_orders/.test(sql)) return { rows: w.cj ? [w.cj] : [] };
    if (/SET status=\$2, last_error_code=\$3/.test(sql)) { w.cj.status = p[1]; w.cj.error = p[2]; return { rows: [] }; }
    if (/SET status='dry_run'/.test(sql)) { w.cj.status = "dry_run"; w.cj.error = null; return { rows: [] }; }
    if (/SET status='submitted'/.test(sql)) { Object.assign(w.cj, { status: "submitted", cj_order_id: p[1], error: null }); return { rows: [] }; }
    if (/JOIN petease_sandbox_cj_orders c/.test(sql)) return { rows: w.cj && w.cj.cj_order_id ? [{ id: 1, cj_order_id: w.cj.cj_order_id }] : [] };
    if (/SET cj_status=\$2/.test(sql)) { Object.assign(w.cj, { cj_status: p[1], tracking: p[2] }); return { rows: [] }; }
    throw new Error("unexpected SQL: " + sql.slice(0, 70));
  };
  db.query = run; db.connect = async () => ({ query: run, release() {} });
  const json = b => ({ ok: true, json: async () => b });
  const cjOk = data => json({ code: 200, result: true, data });
  global.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.includes("developers.cjdropshipping.com")) {
      w.cjCalls.push((o.method || "GET") + " " + u.replace(/\?.*/, "").replace(/^.*api2.0\/v1/, ""));
      if (u.endsWith("/authentication/getAccessToken")) return cjOk({ accessToken: "cj-token" });
      if (u.includes("getInventoryByPid")) return cjOk({ variantInventories: [{ vid: product.cjVariantId, inventory: [{ countryCode: "CN", totalInventory: 13125 }, { countryCode: "US", totalInventory: 0 }] }] });
      if (u.endsWith("/shopping/order/createOrderV2")) {
        w.cjCreates.push(JSON.parse(o.body));
        const next = w.cjOrderResults.shift() || { ok: true };
        return next.ok ? cjOk({ orderId: "CJORDER1" }) : json({ code: 1603000, result: false, message: "x" });
      }
      if (u.includes("getOrderDetail")) return cjOk({ orderStatus: "SHIPPED", trackNumber: "TRK1", trackingUrl: "https://track.example/1" });
      throw new Error("unexpected CJ call " + u);
    }
    if (u.endsWith("/oauth2/token")) return json({ access_token: "t", expires_in: 300 });
    if (u.endsWith("/verify-webhook-signature")) return json({ verification_status: "SUCCESS" });
    if (u.endsWith("/v2/checkout/orders") && o.method === "POST") {
      const body = JSON.parse(o.body);
      w.paypalOrder = { id: OID, intent: "CAPTURE", status: "APPROVED", payer: { email_address: "buyer@example.com" },
        purchase_units: [{ ...body.purchase_units[0], shipping: { name: { full_name: "Test Buyer" },
          address: { address_line_1: "1 Main St", admin_area_2: "Austin", admin_area_1: "TX", postal_code: "78701", country_code: "US" } } }] };
      return json({ id: OID });
    }
    if (u.endsWith("/capture")) { w.captured = true;
      return json({ status: "COMPLETED", purchase_units: [{ payments: { captures: [{ id: CAP, status: "COMPLETED", amount: w.paypalOrder.purchase_units[0].amount }] } }] }); }
    if (u.endsWith("/v2/checkout/orders/" + OID)) { const unit = w.paypalOrder.purchase_units[0];
      return json({ ...w.paypalOrder, status: w.captured ? "COMPLETED" : "APPROVED",
        purchase_units: [{ ...unit, payments: w.captured ? { captures: [{ id: CAP, status: "COMPLETED", amount: unit.amount }] } : undefined }] }); }
    throw new Error("unexpected fetch " + u);
  };
  return w;
}
const mkRes = () => ({ headers: {}, statusCode: null, body: null, setHeader(k, v) { this.headers[k] = v; return this; },
  status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } });
const post = async (h, body) => { const r = mkRes(); await h({ method: "POST", headers: { origin: ORIGIN }, body }, r); return r; };
async function hook(id) {
  const raw = JSON.stringify({ id, event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: CAP, status: "COMPLETED", supplementary_data: { related_ids: { order_id: OID } } } });
  const req = Readable.from([Buffer.from(raw)]);
  Object.assign(req, { method: "POST", headers: { "paypal-auth-algo": "a", "paypal-cert-url": "c", "paypal-transmission-id": "i", "paypal-transmission-sig": "s", "paypal-transmission-time": "t" } });
  const r = mkRes(); await webhook(req, r); return r;
}
const admin = async (body, headers = { authorization: "Bearer admin-token-123" }) => { const r = mkRes(); await adminCj({ method: "POST", headers, body }, r); return r; };
const checkout = async () => { await post(create, { quantity: 2 }); const r = await post(capture, { orderId: OID }); assert.equal(r.statusCode, 200); };
const orderCreations = w => w.cjCalls.filter(c => /createOrder/.test(c));

test("flag off (default): a paid order touches CJ zero times", async () => {
  const w = world(); await checkout();
  const r = await hook("WH-1");
  assert.equal(r.statusCode, 200); assert.equal(r.body.cj, undefined);
  assert.equal(w.cjCalls.length, 0); assert.equal(w.cj, null);
  assert.equal(w.addresses[0].email, "buyer@example.com");
});

test("enabled but not approved: dry run only, duplicates and admin submit never create a CJ order", async () => {
  const w = world(); process.env.CJ_ORDER_SUBMISSION_ENABLED = "true"; await checkout();
  const r = await hook("WH-1");
  assert.equal(r.statusCode, 200); assert.equal(r.body.cj, "dry_run");
  assert.equal(w.cj.status, "dry_run");
  await hook("WH-1"); await hook("WH-2");
  const a = await admin({ orderId: OID, action: "submit" });
  assert.equal(a.statusCode, 200); assert.equal(a.body.result.status, "dry_run");
  assert.equal(orderCreations(w).length, 0); assert.equal(w.cjCreates.length, 0);
});

test("approved sandbox mode: one CJ order from China with the exact variant, address and carrier; duplicates are ignored; tracking syncs", async () => {
  const w = world(); Object.assign(process.env, { CJ_ORDER_SUBMISSION_ENABLED: "true", CJ_ORDER_CREATION_APPROVAL: ORDER_CREATION_APPROVAL, CJ_FACTORY_FULFILLMENT_CONFIRMED: "true" });
  await checkout();
  const r = await hook("WH-1");
  assert.equal(r.body.cj, "submitted");
  assert.equal(w.cjCreates.length, 1);
  assert.deepEqual(w.cjCreates[0], { orderNumber: "PETEASE-1", shippingCountryCode: "US", shippingCountry: "United States", shippingProvince: "TX",
    shippingCity: "Austin", shippingAddress: "1 Main St", shippingCustomerName: "Test Buyer", shippingZip: "78701", fromCountryCode: "CN",
    logisticName: "CJPacket Ordinary", isSandbox: 1, products: [{ vid: product.cjVariantId, quantity: 2 }] });
  await hook("WH-1"); await hook("WH-2"); await admin({ orderId: OID, action: "submit" });
  assert.equal(w.cjCreates.length, 1); assert.equal(w.cj.cj_order_id, "CJORDER1");
  const s = await admin({ orderId: OID, action: "sync" });
  assert.deepEqual(s.body.result, { status: "synced", cjStatus: "SHIPPED", hasTracking: true });
  assert.equal(w.cj.tracking, "TRK1");
});

test("a CJ failure keeps the payment recorded; webhook retries are capped and an admin retry reuses the same order number", async () => {
  const w = world({ cjOrderResults: [{ ok: false }] });
  Object.assign(process.env, { CJ_ORDER_SUBMISSION_ENABLED: "true", CJ_ORDER_CREATION_APPROVAL: ORDER_CREATION_APPROVAL, CJ_FACTORY_FULFILLMENT_CONFIRMED: "true" });
  await checkout();
  const r = await hook("WH-1");
  assert.equal(r.statusCode, 200); assert.equal(r.body.verified, true); assert.equal(r.body.cj, "failed");
  assert.equal(w.orders[0].payment_status, "completed"); assert.equal(w.cj.error, "CJ_1603000");
  const a = await admin({ orderId: OID, action: "submit" });
  assert.equal(a.body.result.status, "submitted");
  assert.equal(w.cjCreates.length, 2);
  assert.equal(w.cjCreates[0].orderNumber, w.cjCreates[1].orderNumber);
  await hook("WH-2"); assert.equal(w.cjCreates.length, 2);
});

test("approved mode still blocks while factory ordering is unconfirmed or stock/carrier is wrong", async () => {
  let w = world(); Object.assign(process.env, { CJ_ORDER_SUBMISSION_ENABLED: "true", CJ_ORDER_CREATION_APPROVAL: ORDER_CREATION_APPROVAL });
  await checkout(); let r = await hook("WH-1");
  assert.equal(r.body.cj, "blocked"); assert.match(w.cj.error, /factory_fulfillment_unconfirmed/); assert.equal(w.cjCreates.length, 0);
  w = world(); Object.assign(process.env, { CJ_ORDER_SUBMISSION_ENABLED: "true", CJ_ORDER_CREATION_APPROVAL: ORDER_CREATION_APPROVAL,
    CJ_FACTORY_FULFILLMENT_CONFIRMED: "true", CJ_ORIGIN: "US" });
  await checkout(); r = await hook("WH-1");
  assert.match(w.cj.error, /insufficient_confirmed_stock/); assert.equal(w.cjCreates.length, 0);
});

test("admin endpoint rejects missing/wrong tokens, browser origins, bad input and wrong methods", async () => {
  const w = world(); process.env.CJ_ORDER_SUBMISSION_ENABLED = "true";
  assert.equal((await admin({ orderId: OID, action: "submit" }, {})).statusCode, 401);
  assert.equal((await admin({ orderId: OID, action: "submit" }, { authorization: "Bearer wrong" })).statusCode, 401);
  assert.equal((await admin({ orderId: OID, action: "submit" }, { authorization: "Bearer admin-token-123", origin: ORIGIN })).statusCode, 403);
  assert.equal((await admin({ orderId: "x", action: "submit" })).statusCode, 400);
  assert.equal((await admin({ orderId: OID, action: "delete" })).statusCode, 400);
  const g = mkRes(); await adminCj({ method: "GET", headers: {}, body: {} }, g); assert.equal(g.statusCode, 405);
  delete process.env.PETEASE_ADMIN_TOKEN;
  assert.equal((await admin({ orderId: OID, action: "submit" })).statusCode, 503);
  assert.equal(w.cjCalls.length, 0);
});
