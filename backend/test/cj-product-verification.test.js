const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/cj-product");
const product = require("../lib/product");

const saved = { fetch: global.fetch, key: process.env.CJ_API_KEY };
test.afterEach(() => { global.fetch = saved.fetch; saved.key === undefined ? delete process.env.CJ_API_KEY : process.env.CJ_API_KEY = saved.key; });

test("cj-product returns a verification block for the mapped product (mocked CJ, read-only)", async () => {
  process.env.CJ_API_KEY = "test-key";
  const calls = [];
  const ok = data => ({ ok: true, json: async () => ({ code: 200, result: true, data }) });
  global.fetch = async (url, o = {}) => {
    const u = String(url); calls.push((o.method || "GET") + " " + u.replace(/\?.*/, ""));
    if (u.endsWith("/getAccessToken")) return ok({ accessToken: "tok" });
    if (u.includes("/product/query")) { assert.match(u, new RegExp(product.cjProductId)); return ok({ pid: product.cjProductId, productNameEn: "Roller" }); }
    if (u.includes("/product/variant/query")) return ok([{ vid: product.cjVariantId, variantSku: product.sku, variantSellPrice: 1.39, variantWeight: 170, variantLength: 220, variantWidth: 210, variantHeight: 60 }]);
    if (u.includes("getInventoryByPid")) return ok({ variantInventories: [{ vid: product.cjVariantId, inventory: [{ countryCode: "CN", factoryInventory: 13125, totalInventory: 13125 }, { countryCode: "US", totalInventory: 0 }] }] });
    if (u.endsWith("/freightCalculate")) return ok(product.shippingQuotes.map(q => ({ logisticName: q.logisticName, logisticPrice: q.priceUsd })));
    throw new Error("unexpected " + u);
  };
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method: "GET", headers: {} }, res);
  assert.equal(res.code, 200);
  assert.equal(res.body.verification.ok, true);
  assert.deepEqual(res.body.verification.checks.filter(c => c.name.startsWith("shipping:")).map(c => c.name), ["shipping:CJPacket Ordinary", "shipping:YunExpress Ordinary"]);
  assert.equal(res.body.checkout, "disabled");
  assert.equal(calls.some(c => c.startsWith("POST") && /createOrder/.test(c)), false);
});
