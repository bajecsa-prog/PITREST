const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("../lib/db");
const product = require("../lib/product");
const { maybeSubmit, syncTracking, MAX_ATTEMPTS } = require("../lib/cj-submit");
const { createCjClient, ORDER_CREATION_APPROVAL } = require("../lib/cj-client");

const ENV = ["CJ_ORDER_CREATION_APPROVAL", "CJ_ORDER_SUBMISSION_ENABLED", "CJ_API_KEY", "CJ_LOGISTIC_NAME", "CJ_ORIGIN", "CJ_FACTORY_FULFILLMENT_CONFIRMED"];
const saved = { query: db.query, env: Object.fromEntries(ENV.map(k => [k, process.env[k]])) };
test.afterEach(() => { db.query = saved.query;
  for (const [k, v] of Object.entries(saved.env)) v === undefined ? delete process.env[k] : process.env[k] = v; });

function enable({ factory = "true", live = true } = {}) {
  if (live) process.env.CJ_ORDER_CREATION_APPROVAL = ORDER_CREATION_APPROVAL; else delete process.env.CJ_ORDER_CREATION_APPROVAL;
  Object.assign(process.env, { CJ_ORDER_SUBMISSION_ENABLED: "true", CJ_API_KEY: "test-key",
    CJ_LOGISTIC_NAME: "CJPacket Ordinary", CJ_ORIGIN: "CN", CJ_FACTORY_FULFILLMENT_CONFIRMED: factory });
}
// In-memory stand-in for the three tables the pipeline touches.
function fakeDb({ paid = true, address = true } = {}) {
  const st = { cj: null, events: [], calls: 0 };
  db.query = async (sql, p = []) => {
    st.calls++;
    if (/FROM petease_sandbox_orders o\s+LEFT JOIN/.test(sql)) return { rows: [{ id: 7, sku: product.sku, quantity: 2,
      payment_status: paid ? "completed" : "created", paypal_capture_id: paid ? "CAP1" : null,
      ...(address ? { full_name: "Test Buyer", line1: "1 Main St", line2: null, city: "Austin", state: "TX", postal_code: "78701", country_code: "US" } : {}) }] };
    if (/INSERT INTO petease_sandbox_cj_orders/.test(sql)) {
      if (st.cj) return { rows: [] };
      st.cj = { id: 1, status: "pending", attempts: 1, cj_order_id: null, fresh: true }; return { rows: [{ id: 1, attempts: 1 }] };
    }
    if (/UPDATE petease_sandbox_cj_orders SET status='pending'/.test(sql)) {
      const c = st.cj, manual = p[2];
      if (!c || !(["failed", "blocked"].includes(c.status) || (manual && c.status === "dry_run")) || !(c.attempts < p[1] || manual)) return { rows: [] };
      c.status = "pending"; c.attempts++; return { rows: [{ id: 1, attempts: c.attempts }] };
    }
    if (/SELECT status, cj_order_id, attempts FROM petease_sandbox_cj_orders/.test(sql)) return { rows: st.cj ? [st.cj] : [] };
    if (/SET status=\$2, last_error_code=\$3/.test(sql)) { st.cj.status = p[1]; st.cj.error = p[2]; return { rows: [] }; }
    if (/SET status='dry_run'/.test(sql)) { Object.assign(st.cj, { status: "dry_run", logistic: p[1], error: null }); return { rows: [] }; }
    if (/SET status='submitted'/.test(sql)) { Object.assign(st.cj, { status: "submitted", cj_order_id: p[1], logistic: p[2] }); return { rows: [] }; }
    if (/INSERT INTO petease_sandbox_order_events/.test(sql)) { st.events.push(p[2]); return { rows: [] }; }
    if (/JOIN petease_sandbox_cj_orders c/.test(sql)) return { rows: st.cj && st.cj.cj_order_id ? [{ id: 7, cj_order_id: st.cj.cj_order_id }] : [] };
    if (/SET cj_status=\$2/.test(sql)) { Object.assign(st.cj, { cj_status: p[1], tracking: p[2], url: p[3] }); return { rows: [] }; }
    throw new Error("unexpected SQL: " + sql.slice(0, 60));
  };
  return st;
}
function fakeCj({ stock = { CN: 13125, US: 0 }, order = { ok: true, orderId: "CJ123" } } = {}) {
  const c = { creates: [], async getVariantStock() { return stock; },
    async createOrder(payload) { c.creates.push(payload); return typeof order === "function" ? order() : order; },
    async getOrder() { return { orderStatus: "SHIPPED", trackNumber: "TRK1", trackingUrl: "https://track.example/TRK1" }; } };
  return c;
}

test("does nothing and touches no database while the feature flag is off", async () => {
  delete process.env.CJ_ORDER_SUBMISSION_ENABLED;
  const st = fakeDb(); const cj = fakeCj();
  assert.deepEqual(await maybeSubmit("5O190127TN364715T", { cj }), { status: "disabled" });
  assert.equal(st.calls, 0); assert.equal(cj.creates.length, 0);
});

test("stays blocked until factory ordering is confirmed, and never calls CJ", async () => {
  enable({ factory: "false" }); const st = fakeDb(); const cj = fakeCj();
  const r = await maybeSubmit("5O190127TN364715T", { cj });
  assert.equal(r.status, "blocked"); assert.match(st.cj.error, /factory_fulfillment_unconfirmed/);
  assert.equal(cj.creates.length, 0);
});

test("blocks unpaid orders, missing addresses and carriers outside the allowlist", async () => {
  enable(); let st = fakeDb({ paid: false, address: false });
  await maybeSubmit("5O190127TN364715T", { cj: fakeCj() });
  assert.match(st.cj.error, /payment_not_completed.*shipping_address_missing/);
  enable(); process.env.CJ_LOGISTIC_NAME = "LuWei"; st = fakeDb();
  await maybeSubmit("5O190127TN364715T", { cj: fakeCj() });
  assert.match(st.cj.error, /logistic_name_not_allowed/);
});

test("submits a sandbox order once and saves the CJ order ID; repeats never create a second order", async () => {
  enable(); const st = fakeDb(); const cj = fakeCj();
  const first = await maybeSubmit("5O190127TN364715T", { cj });
  assert.deepEqual(first, { status: "submitted", cjOrderId: "CJ123" });
  const p = cj.creates[0];
  assert.equal(p.orderNumber, "PETEASE-7"); assert.equal(p.isSandbox, 1); assert.equal(p.fromCountryCode, "CN");
  assert.equal(p.logisticName, "CJPacket Ordinary"); assert.equal("payType" in p, false);
  assert.deepEqual(p.products, [{ vid: product.cjVariantId, quantity: 2 }]);
  const again = await maybeSubmit("5O190127TN364715T", { cj });
  const manual = await maybeSubmit("5O190127TN364715T", { cj, manual: true });
  assert.equal(again.duplicate, true); assert.equal(manual.duplicate, true);
  assert.equal(cj.creates.length, 1); assert.equal(st.cj.cj_order_id, "CJ123");
});

test("a concurrent submission already in progress is not duplicated", async () => {
  enable(); const st = fakeDb(); const cj = fakeCj();
  st.cj = { id: 1, status: "pending", attempts: 1, cj_order_id: null };
  const r = await maybeSubmit("5O190127TN364715T", { cj });
  assert.equal(r.duplicate, true); assert.equal(cj.creates.length, 0);
});

test("CJ rejection is stored as failed, retries are capped, and an admin retry can override", async () => {
  enable(); const st = fakeDb();
  const cj = fakeCj({ order: { ok: false, code: "1603000" } });
  for (let i = 0; i < MAX_ATTEMPTS + 2; i++) await maybeSubmit("5O190127TN364715T", { cj });
  assert.equal(st.cj.status, "failed"); assert.equal(st.cj.error, "CJ_1603000");
  assert.equal(cj.creates.length, MAX_ATTEMPTS);
  cj.creates.length = 0; cj.order = null;
  const ok = fakeCj(); const r = await maybeSubmit("5O190127TN364715T", { cj: ok, manual: true });
  assert.equal(r.status, "submitted"); assert.equal(ok.creates.length, 1);
});

test("a network failure while creating the CJ order is recorded and retryable", async () => {
  enable(); const st = fakeDb();
  const cj = fakeCj({ order: () => { throw new Error("timeout"); } });
  assert.equal((await maybeSubmit("5O190127TN364715T", { cj })).status, "failed");
  assert.equal(st.cj.error, "CJ_REQUEST_FAILED");
  assert.equal((await maybeSubmit("5O190127TN364715T", { cj: fakeCj() })).status, "submitted");
});

test("zero stock at the chosen origin blocks the order instead of calling CJ", async () => {
  enable(); process.env.CJ_ORIGIN = "US"; const st = fakeDb(); const cj = fakeCj();
  await maybeSubmit("5O190127TN364715T", { cj });
  assert.match(st.cj.error, /insufficient_confirmed_stock/); assert.equal(cj.creates.length, 0);
});

test("tracking sync stores status and number, accepting only https tracking links", async () => {
  enable(); const st = fakeDb(); const cj = fakeCj();
  await maybeSubmit("5O190127TN364715T", { cj });
  assert.deepEqual(await syncTracking("5O190127TN364715T", { cj }), { status: "synced", cjStatus: "SHIPPED", hasTracking: true });
  assert.equal(st.cj.tracking, "TRK1"); assert.equal(st.cj.url, "https://track.example/TRK1");
});

test("enabled without the adult approval value is a dry run: validated, recorded, never sent to CJ", async () => {
  enable({ factory: "false", live: false }); const st = fakeDb(); const cj = fakeCj();
  const r = await maybeSubmit("5O190127TN364715T", { cj });
  assert.deepEqual(r, { status: "dry_run", warnings: ["factory_fulfillment_unconfirmed"] });
  assert.equal(st.cj.status, "dry_run"); assert.equal(st.cj.cj_order_id, null);
  assert.equal(cj.creates.length, 0);
  assert.equal((await maybeSubmit("5O190127TN364715T", { cj })).duplicate, true); // duplicate webhook
  assert.equal(cj.creates.length, 0);
});

test("dry run still blocks unpaid orders and bad carriers", async () => {
  enable({ live: false }); process.env.CJ_LOGISTIC_NAME = "LuWei"; const st = fakeDb({ paid: false });
  await maybeSubmit("5O190127TN364715T", { cj: fakeCj() });
  assert.equal(st.cj.status, "blocked"); assert.match(st.cj.error, /payment_not_completed.*logistic_name_not_allowed/);
});

test("an admin can re-run a dry run, and once approved can promote it to a real sandbox submission", async () => {
  enable({ live: false }); const st = fakeDb(); const cj = fakeCj();
  await maybeSubmit("5O190127TN364715T", { cj });
  assert.equal(st.cj.status, "dry_run");
  enable({ live: true });
  assert.equal((await maybeSubmit("5O190127TN364715T", { cj })).duplicate, true);   // webhook retry cannot promote it
  assert.equal(cj.creates.length, 0);
  assert.equal((await maybeSubmit("5O190127TN364715T", { cj, manual: true })).status, "submitted");
  assert.equal(cj.creates.length, 1);
});

test("the CJ client refuses to create orders without approval or without isSandbox=1, before any network call", async () => {
  let fetched = 0; const realFetch = global.fetch; global.fetch = async () => { fetched++; throw new Error("no network"); };
  try {
    const client = createCjClient("test-key");
    delete process.env.CJ_ORDER_CREATION_APPROVAL;
    await assert.rejects(client.createOrder({ isSandbox: 1 }), /CJ_ORDER_CREATION_NOT_APPROVED/);
    process.env.CJ_ORDER_CREATION_APPROVAL = "yes";
    await assert.rejects(client.createOrder({ isSandbox: 1 }), /CJ_ORDER_CREATION_NOT_APPROVED/);
    process.env.CJ_ORDER_CREATION_APPROVAL = ORDER_CREATION_APPROVAL;
    await assert.rejects(client.createOrder({ isSandbox: 0 }), /CJ_ORDER_CREATION_NOT_APPROVED/);
    await assert.rejects(client.createOrder(null), /CJ_ORDER_CREATION_NOT_APPROVED/);
    assert.equal(fetched, 0);
  } finally { global.fetch = realFetch; }
});

test("inventory errors are stored as a fixed safe code, never a raw error message", async () => {
  enable(); const st = fakeDb(); const cj = fakeCj();
  cj.getVariantStock = async () => { throw new Error("fetch failed https://secret.example/?key=abc"); };
  await maybeSubmit("5O190127TN364715T", { cj });
  assert.equal(st.cj.error, "CJ_INVENTORY_UNAVAILABLE");
});
