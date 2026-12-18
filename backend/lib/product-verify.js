// Compares live CJ data with the owner-supplied product facts. Pure function; read-only.
const product = require("./product");
const near = (a, b, tol = 0.011) => Number.isFinite(a) && Math.abs(a - b) <= tol;

function verifyProduct({ rawVariant, safeVariant, shippingCheck }) {
  const e = product.expected;
  const inv = code => (safeVariant?.inventoryByCountry || []).find(i => i.countryCode === code);
  const cn = inv("CN"), us = inv("US");
  const quotes = shippingCheck?.options || [];
  const checks = [
    ["variant_id", product.cjVariantId, String(rawVariant?.vid ?? "")],
    ["variant_sku", product.sku, rawVariant?.variantSku],
    ["cost_usd", e.costUsd, Number(rawVariant?.variantSellPrice)],
    ["weight_g", e.weightG, Number(rawVariant?.variantWeight)],
    ["length_mm", e.lengthMm, Number(rawVariant?.variantLength)],
    ["width_mm", e.widthMm, Number(rawVariant?.variantWidth)],
    ["height_mm", e.heightMm, Number(rawVariant?.variantHeight)]
  ].map(([name, expected, actual]) => ({ name, expected, actual,
    pass: typeof expected === "number" ? near(actual, expected) : actual === expected }));
  checks.push({ name: "factory_stock_cn_positive", expected: ">0", actual: cn?.factoryInventory ?? null, pass: Number(cn?.factoryInventory) > 0 });
  checks.push({ name: "us_stock", expected: e.usStock, actual: us?.totalInventory ?? 0, pass: true, informational: true });
  for (const q of product.shippingQuotes) {
    const live = quotes.find(o => o.method === q.logisticName);
    checks.push({ name: "shipping:" + q.logisticName, expected: q.priceUsd, actual: live?.shippingUsd ?? null,
      pass: !!live && near(live.shippingUsd, q.priceUsd, 0.5) });
  }
  const failed = checks.filter(c => !c.pass).map(c => c.name);
  return { ok: failed.length === 0, failed, checks,
    note: "Read-only. factory-direct fulfillment is NOT confirmed by these checks." };
}
module.exports = { verifyProduct };
