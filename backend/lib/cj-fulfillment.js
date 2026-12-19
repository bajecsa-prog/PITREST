// CJ fulfillment preparation. DRY-RUN ONLY: builds and validates a payload,
// never contacts CJ and never places a supplier order.
// Field names verified 2026-12-18 against CJ docs (shopping/order/createOrderV2):
// https://developers.cjdropshipping.com/en/api/api2/api/shopping.html
// payType is omitted (create only, no payment). isSandbox is forced to 1.
const product = require("./product");
const SKU = product.sku;
const ALLOWED_LOGISTICS = product.shippingQuotes.map(q => q.logisticName);

// stock: units available at the chosen origin (CN factory stock or US warehouse stock).
// factoryFulfillmentConfirmed must stay false until CJ confirms in writing that factory
// (CN) stock can be ordered through createOrderV2 for this variant.
function checkFulfillable({ order, address, variant, logisticName, origin = "CN", factoryFulfillmentConfirmed = false }) {
  const blockers = [];
  if (!order || order.payment_status !== "completed" || !order.paypal_capture_id) blockers.push("payment_not_completed");
  if (!order || order.sku !== SKU) blockers.push("sku_mismatch");
  if (!address) blockers.push("shipping_address_missing");
  if (!variant || String(variant.vid) !== product.cjVariantId) blockers.push("cj_variant_mismatch");
  if (!ALLOWED_LOGISTICS.includes(logisticName)) blockers.push("logistic_name_not_allowed");
  if (!["CN", "US"].includes(origin)) blockers.push("origin_invalid");
  if (origin === "CN" && !factoryFulfillmentConfirmed) blockers.push("factory_fulfillment_unconfirmed");
  const stock = Number(variant && variant.stock);
  if (!Number.isFinite(stock) || stock < Number(order && order.quantity)) blockers.push("insufficient_confirmed_stock");
  return { fulfillable: blockers.length === 0, blockers };
}

function buildCjOrderPayload(input) {
  const { order, address, variant, logisticName } = input;
  const origin = input.origin || "CN";
  const check = checkFulfillable(input);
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
      fromCountryCode: origin,
      logisticName,
      isSandbox: 1,
      products: [{ vid: String(variant.vid), quantity: Number(order.quantity) }]
    }
  };
}

module.exports = { checkFulfillable, buildCjOrderPayload, SKU, ALLOWED_LOGISTICS };
