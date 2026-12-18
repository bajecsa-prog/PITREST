const test = require("node:test");
const assert = require("node:assert/strict");
const { checkFulfillable, buildCjOrderPayload } = require("../lib/cj-fulfillment");

const order = { id: 5, sku: "CJMY200580801AZ", quantity: 2, payment_status: "completed", paypal_capture_id: "C1" };
const address = { fullName: "Test Buyer", line1: "1 Main St", line2: "", city: "Austin", state: "TX", postalCode: "78701", countryCode: "US" };

test("blocks fulfillment when confirmed stock is zero", () => {
  const r = buildCjOrderPayload({ order, address, variant: { vid: "V1", usStock: 0 }, logisticName: "CJPacket" });
  assert.equal(r.ok, false);
  assert.deepEqual(r.blockers, ["insufficient_confirmed_stock"]);
  assert.equal(r.payload, null);
});
test("blocks unpaid orders and missing address", () => {
  const r = checkFulfillable({ order: { ...order, payment_status: "created", paypal_capture_id: null }, address: null, variant: { vid: "V1", usStock: 9 }, logisticName: "CJPacket" });
  assert.deepEqual(r.blockers, ["payment_not_completed", "shipping_address_missing"]);
});
test("builds a dry-run payload only when everything is confirmed", () => {
  const r = buildCjOrderPayload({ order, address, variant: { vid: "V1", usStock: 2 }, logisticName: "CJPacket" });
  assert.equal(r.ok, true);
  assert.equal(r.payload.isSandbox, 1);
  assert.equal(r.payload.shippingCountry, "United States");
  assert.equal("payType" in r.payload, false);
  assert.equal(r.payload.orderNumber, "PETEASE-5");
  assert.deepEqual(r.payload.products, [{ vid: "V1", quantity: 2 }]);
});

test("blocks when logistic name is missing", () => {
  const r = checkFulfillable({ order, address, variant: { vid: "V1", usStock: 5 } });
  assert.deepEqual(r.blockers, ["logistic_name_missing"]);
});
