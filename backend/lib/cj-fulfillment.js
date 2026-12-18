// CJ fulfillment preparation. DRY-RUN ONLY: builds and validates a payload,
// never contacts CJ and never places a supplier order.
// Field names verified 2026-12-18 against CJ docs (shopping/order/createOrderV2):
// https://developers.cjdropshipping.com/en/api/api2/api/shopping.html
// payType is omitted (create only, no payment). isSandbox is forced to 1.
const SKU = "CJMY200580801AZ";

function checkFulfillable({ order, address, variant, logisticName }) {
  const blockers = [];
  if (!order || order.payment_status !== "completed" || !order.paypal_capture_id) blockers.push("payment_not_completed");
  if (!order || order.sku !== SKU) blockers.push("sku_mismatch");
  if (!address) blockers.push("shipping_address_missing");
  if (!variant || !variant.vid) blockers.push("cj_variant_missing");
  if (typeof logisticName !== "string" || !logisticName.trim()) blockers.push("logistic_name_missing");
  const stock = Number(variant && variant.usStock);
  if (!Number.isFinite(stock) || stock < Number(order && order.quantity)) blockers.push("insufficient_confirmed_stock");
  return { fulfillable: blockers.length === 0, blockers };
}

function buildCjOrderPayload({ order, address, variant, logisticName }) {
  const check = checkFulfillable({ order, address, variant, logisticName });
  if (!check.fulfillable) return { ok: false, blockers: check.blockers, payload: null };
  return {
    ok: true,
    blockers: [],
    payload: {
      orderNumber: "PETEASE-" + order.id,
      shippingCountryCode: address.countryCode,
      shippingCountry: "United States",
      shippingProvince: address.state,
      shippingCity: address.city,
      shippingAddress: address.line1,
      shippingAddress2: address.line2 || undefined,
      shippingCustomerName: address.fullName.slice(0, 50),
      shippingZip: address.postalCode,
      fromCountryCode: "US",
      logisticName: logisticName.trim().slice(0, 50),
      isSandbox: 1,
      products: [{ vid: String(variant.vid), quantity: Number(order.quantity) }]
    }
  };
}

module.exports = { checkFulfillable, buildCjOrderPayload, SKU };
