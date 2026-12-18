const test = require("node:test");
const assert = require("node:assert/strict");
const { checkFulfillable, buildCjOrderPayload } = require("../lib/cj-fulfillment");
const { verifyProduct } = require("../lib/product-verify");
const product = require("../lib/product");

const order = { id: 5, sku: "CJMY200580801AZ", quantity: 2, payment_status: "completed", paypal_capture_id: "C1" };
const address = { fullName: "Test Buyer", line1: "1 Main St", line2: "", city: "Austin", state: "TX", postalCode: "78701", countryCode: "US" };
const variant = { vid: product.cjVariantId, stock: 13125 };
const ok = { order, address, variant, logisticName: "YunExpress Ordinary", origin: "CN", factoryFulfillmentConfirmed: true };

test("blocks US-origin fulfillment when US stock is zero", () => {
  const r = buildCjOrderPayload({ ...ok, origin: "US", variant: { ...variant, stock: 0 } });
  assert.deepEqual(r.blockers, ["insufficient_confirmed_stock"]);
  assert.equal(r.payload, null);
});
test("factory (CN) fulfillment stays blocked until CJ confirms it", () => {
  const r = buildCjOrderPayload({ ...ok, factoryFulfillmentConfirmed: false });
  assert.deepEqual(r.blockers, ["factory_fulfillment_unconfirmed"]);
});
test("blocks unpaid orders, missing address, wrong variant and unlisted carrier", () => {
  const r = checkFulfillable({ ...ok, order: { ...order, payment_status: "created", paypal_capture_id: null }, address: null,
    variant: { vid: "other", stock: 9 }, logisticName: "Mystery" });
  assert.deepEqual(r.blockers, ["payment_not_completed", "shipping_address_missing", "cj_variant_mismatch", "logistic_name_not_allowed"]);
});
test("builds a sandbox dry-run payload from China only when everything is confirmed", () => {
  const r = buildCjOrderPayload(ok);
  assert.equal(r.ok, true);
  assert.equal(r.payload.fromCountryCode, "CN");
  assert.equal(r.payload.isSandbox, 1);
  assert.equal(r.payload.shippingCountry, "United States");
  assert.equal("payType" in r.payload, false);
  assert.deepEqual(r.payload.products, [{ vid: product.cjVariantId, quantity: 2 }]);
});

const raw = { vid: product.cjVariantId, variantSku: product.sku, variantSellPrice: 1.39, variantWeight: 170, variantLength: 220, variantWidth: 210, variantHeight: 60 };
const safe = { inventoryByCountry: [{ countryCode: "CN", factoryInventory: 13125, totalInventory: 13125 }, { countryCode: "US", totalInventory: 0 }] };
const shipping = { options: [
  { method: "CJPacket Ordinary", shippingUsd: 7.27 }, { method: "YunExpress Ordinary", shippingUsd: 7.77 }] };

test("product verification passes when CJ data matches the owner's facts", () => {
  const v = verifyProduct({ rawVariant: raw, safeVariant: safe, shippingCheck: shipping });
  assert.equal(v.ok, true);
});
test("product verification reports price, stock and shipping drift", () => {
  const v = verifyProduct({ rawVariant: { ...raw, variantSellPrice: 2.5 },
    safeVariant: { inventoryByCountry: [{ countryCode: "CN", factoryInventory: 0 }] },
    shippingCheck: { options: [{ method: "YunExpress Ordinary", shippingUsd: 9.5 }] } });
  assert.deepEqual(v.failed, ["cost_usd", "factory_stock_cn_positive", "shipping:CJPacket Ordinary", "shipping:YunExpress Ordinary"]);
});

test("LuWei and the old YunExpress name are not accepted or required", () => {
  assert.ok(checkFulfillable({ ...ok, logisticName: "LuWei" }).blockers.includes("logistic_name_not_allowed"));
  assert.ok(checkFulfillable({ ...ok, logisticName: "YunExpress" }).blockers.includes("logistic_name_not_allowed"));
  assert.deepEqual(product.shippingQuotes.map(q => q.logisticName), ["CJPacket Ordinary", "YunExpress Ordinary"]);
  const v = verifyProduct({ rawVariant: raw, safeVariant: safe, shippingCheck: shipping });
  assert.equal(v.checks.some(c => /LuWei/.test(c.name)), false);
});
test("fulfillment stays blocked while factory ordering is unconfirmed", () => {
  const r = checkFulfillable({ ...ok, factoryFulfillmentConfirmed: undefined, logisticName: "CJPacket Ordinary" });
  assert.deepEqual(r.blockers, ["factory_fulfillment_unconfirmed"]);
});
