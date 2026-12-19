const test = require("node:test");
const assert = require("node:assert/strict");
const { fromPayPalShipping } = require("../lib/shipping-address");

const good = { shipping: { name: { full_name: "Test Buyer" }, address: {
  address_line_1: "1 Main St", admin_area_2: "Austin", admin_area_1: "tx", postal_code: "78701", country_code: "us" } } };

test("accepts and normalizes a valid US address", () => {
  const r = fromPayPalShipping(good);
  assert.equal(r.ok, true);
  assert.equal(r.address.state, "TX");
  assert.equal(r.address.countryCode, "US");
});
test("rejects missing address", () => {
  assert.deepEqual(fromPayPalShipping({}).errors, ["address_missing"]);
});
test("rejects unsupported country, bad state and bad ZIP", () => {
  const r = fromPayPalShipping({ shipping: { name: { full_name: "A B" }, address: {
    address_line_1: "1 Main St", admin_area_2: "X City", admin_area_1: "ZZ", postal_code: "abc", country_code: "FR" } } });
  assert.equal(r.ok, false);
  assert.ok(r.errors.includes("country_unsupported"));
});
test("rejects bad US state and ZIP", () => {
  const r = fromPayPalShipping({ shipping: { name: { full_name: "A B" }, address: {
    address_line_1: "1 Main St", admin_area_2: "Austin", admin_area_1: "ZZ", postal_code: "abc", country_code: "US" } } });
  assert.deepEqual(r.errors, ["state_invalid", "postal_code_invalid"]);
});
test("strips control characters", () => {
  const g = JSON.parse(JSON.stringify(good));
  g.shipping.address.address_line_1 = "1 Main\nSt\u0000";
  assert.equal(fromPayPalShipping(g).address.line1, "1 Main St");
});
