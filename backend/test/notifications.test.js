const test = require("node:test");
const assert = require("node:assert/strict");
const { buildOrderNotification } = require("../lib/notifications");
const order = { id: 5, quantity: 2, amount: "35.98", blockers: ["insufficient_confirmed_stock"], fullName: "Secret Name", line1: "1 Main St" };

test("builds owner and customer messages without personal data", () => {
  for (const kind of ["owner_paid", "customer_received", "owner_blocked"]) {
    const n = buildOrderNotification(order, kind);
    const blob = JSON.stringify(n);
    assert.ok(blob.includes("PETEASE-5"));
    assert.ok(!blob.includes("Secret Name") && !blob.includes("Main St"));
  }
  assert.match(buildOrderNotification(order, "owner_blocked").text, /insufficient_confirmed_stock/);
});
test("rejects unknown kinds and missing orders", () => {
  assert.throws(() => buildOrderNotification(order, "x"), /UNKNOWN/);
  assert.throws(() => buildOrderNotification(null, "owner_paid"), /ORDER_REQUIRED/);
});
