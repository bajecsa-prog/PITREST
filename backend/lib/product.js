// Single source of truth for the one sellable product. Facts below were supplied by the
// store owner from CJ's console and are re-checked live by lib/product-verify.js.
module.exports = Object.freeze({
  name: "2-in-1 Pet Hair Removal Roller, White Orange",
  cjProductId: "1777181071063396352",
  cjVariantId: "1777181071218585600",
  sku: "CJMY200580801AZ",
  storePriceUsd: 17.99,
  expected: Object.freeze({
    costUsd: 1.39, weightG: 170, lengthMm: 220, widthMm: 210, heightMm: 60,
    factoryStockCN: 13125, usStock: 0
  }),
  // Owner-supplied quotes China -> US (1 unit). Names must match CJ freightCalculate output.
  shippingQuotes: Object.freeze([
    { logisticName: "CJPacket Ordinary", priceUsd: 7.27 },
    { logisticName: "LuWei", priceUsd: 6.96 },
    { logisticName: "YunExpress", priceUsd: 7.77 }
  ])
});
