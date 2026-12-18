// CJ fulfillment preparation. DRY-RUN ONLY: builds and validates a payload,
// never contacts CJ and never places a supplier order.
// NOTE: CJ field names below follow CJ's createOrderV2 shape from memory and must be
// verified against current CJ docs before any live submission is enabled.
const SKU = "CJMY200580801AZ";

function checkFulfillable({ order, address, variant }) {
  const blockers = [];
  if (!order || order.payment_status !== "completed" || !order.paypal_capture_id) blockers.push("payment_not_completed");
  if (!order || order.sku !== SKU) blockers.push("sku_mismatch");
  if (!address) blockers.push("shipping_address_missing");
  if (!variant || !variant.vid) blockers.push("cj_variant_missing");
  const stock = Number(variant && variant.usStock);
  if (!Number.isFinite(stock) || stock < Number(order && order.quantity)) blockers.push("insufficient_confirmed_stock");
  return { fulfillable: blockers.length === 0, blockers };
}

function buildCjOrderPayload({ order, address, variant }) {
  const check = checkFulfillable({ order, address, variant });
  if (!check.fulfillable) return { ok: false, blockers: check.blockers, payload: null };
  return {
    ok: true,
    blockers: [],
    payload: {
      orderNumber: "PETEASE-" + order.id,
      shippingCountryCode: address.countryCode,
      shippingProvince: address.state,
      shippingCity: address.city,
      shippingAddress: address.line1,
      shippingAddress2: address.line2 || undefined,
      shippingCustomerName: address.fullName,
      shippingZip: address.postalCode,
      fromCountryCode: "US",
      products: [{ vid: String(variant.vid), quantity: Number(order.quantity) }]
    }
  };
}

module.exports = { checkFulfillable, buildCjOrderPayload, SKU };
