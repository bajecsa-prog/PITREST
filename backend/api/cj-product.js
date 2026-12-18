const product = require("../lib/product");
const { verifyProduct } = require("../lib/product-verify");

module.exports = async function handler(req, res) {
  const allowedOrigins = new Set([
    "https://bajecsa-prog.github.io",
    "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app"
  ]);
  const origin = req.headers.origin;
  if (allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  // Brief edge caching reduces repeated supplier API calls while keeping stock reasonably fresh.
  res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const apiKey = process.env.CJ_API_KEY;
  if (!apiKey) return res.status(503).json({ ok: false, code: "CJ_API_KEY_MISSING" });

  const productId = product.cjProductId;
  const suppliedSku = product.sku;
  const countryCode = "US";
  const base = "https://developers.cjdropshipping.com/api2.0/v1";

  try {
    const authResponse = await fetch(base + "/authentication/getAccessToken", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey }),
      signal: AbortSignal.timeout(15000)
    });
    const auth = await authResponse.json().catch(() => null);
    const token = auth?.data?.accessToken;
    if (!authResponse.ok || auth?.code !== 200 || auth?.result === false ||
        typeof token !== "string" || !token) {
      return res.status(502).json({
        ok: false,
        authenticated: false,
        code: Number.isInteger(auth?.code) ? auth.code : "CJ_AUTH_FAILED"
      });
    }

    const url = new URL(base + "/product/query");
    url.searchParams.set("pid", productId);
    url.searchParams.set("countryCode", countryCode);
    const response = await fetch(url, {
      method: "GET",
      headers: { "CJ-Access-Token": token },
      signal: AbortSignal.timeout(20000)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.code !== 200 || result?.result === false || !result?.data?.pid) {
      return res.status(502).json({
        ok: false,
        authenticated: true,
        found: false,
        productId,
        suppliedSku,
        countryCode,
        code: Number.isInteger(result?.code) ? result.code : "CJ_PRODUCT_QUERY_FAILED",
        message: typeof result?.message === "string" ? result.message :
          "CJ did not return product details for the product ID."
      });
    }

    const product = result.data;

    // CJ's product details endpoint can omit variants, so query them separately.
    const variantsUrl = new URL(base + "/product/variant/query");
    variantsUrl.searchParams.set("pid", productId);
    // Do not pass countryCode here: CJ then filters out variants without US stock.
    // Fetch the complete variant list, then attach US inventory separately below.
    const variantsResponse = await fetch(variantsUrl, {
      method: "GET",
      headers: { "CJ-Access-Token": token },
      signal: AbortSignal.timeout(20000)
    });
    const variantsResult = await variantsResponse.json().catch(() => null);
    if (!variantsResponse.ok || variantsResult?.code !== 200 ||
        variantsResult?.result === false || !Array.isArray(variantsResult?.data)) {
      return res.status(502).json({
        ok: false,
        authenticated: true,
        found: true,
        code: Number.isInteger(variantsResult?.code) ? variantsResult.code : "CJ_VARIANT_QUERY_FAILED",
        message: typeof variantsResult?.message === "string" ? variantsResult.message :
          "CJ found the product, but did not return its variants.",
        productId,
        checkout: "disabled"
      });
    }

    // Fetch inventory once for the whole product to avoid bursting CJ's
    // per-endpoint request limit with one call per variant.
    const inventoryUrl = new URL(base + "/product/stock/getInventoryByPid");
    inventoryUrl.searchParams.set("pid", productId);
    const inventoryResponse = await fetch(inventoryUrl, {
      method: "GET",
      headers: { "CJ-Access-Token": token },
      signal: AbortSignal.timeout(20000)
    });
    const inventoryResult = await inventoryResponse.json().catch(() => null);
    const inventoryData = inventoryResult?.data;
    const inventoryAvailable = inventoryResponse.ok &&
      inventoryResult?.code === 200 &&
      inventoryData && Array.isArray(inventoryData.variantInventories);
    const stockByVid = new Map(
      (inventoryAvailable ? inventoryData.variantInventories : []).map((entry) => [
        String(entry.vid),
        Array.isArray(entry.inventory) ? entry.inventory : []
      ])
    );

    const safeVariants = variantsResult.data.map((variant) => {
      const stock = stockByVid.get(String(variant.vid));
      return {
        variantSku: variant.variantSku || null,
        variantName: variant.variantNameEn || null,
        variantKey: variant.variantKey || null,
        variantId: variant.vid || null,
        weightG: Number.isFinite(Number(variant.variantWeight)) ? Number(variant.variantWeight) : null,
        dimensionsMm: [variant.variantLength, variant.variantWidth, variant.variantHeight].map(Number),
        priceUsd: Number.isFinite(Number(variant.variantSellPrice)) ? Number(variant.variantSellPrice) : null,
        inventoryByCountry: (stock || []).map((item) => ({
          countryCode: item.countryCode || null,
          warehouse: item.areaEn || null,
          totalInventory: Number.isFinite(Number(item.totalInventory)) ? Number(item.totalInventory) : null,
          cjInventory: Number.isFinite(Number(item.cjInventory)) ? Number(item.cjInventory) : null,
          factoryInventory: Number.isFinite(Number(item.factoryInventory)) ? Number(item.factoryInventory) : null
        }))
      };
    });

    // Read-only shipping estimate for one unit to a generic US test ZIP.
    // CJ's documented simple freight endpoint accepts country codes, ZIP and variant ID.
    const selectedVariant = variantsResult.data.find((variant) => variant.variantSku === suppliedSku);
    let shippingCheck = {
      checked: false,
      destination: { countryCode: "US", zip: "10001", city: "New York", state: "New York" },
      originCountryCode: "CN",
      quantity: 1,
      options: [],
      code: "CJ_VARIANT_FOR_SHIPPING_NOT_FOUND"
    };

    if (selectedVariant?.vid) {
      try {
        const freightResponse = await fetch(base + "/logistic/freightCalculate", {
          method: "POST",
          headers: {
            "CJ-Access-Token": token,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            startCountryCode: "CN",
            endCountryCode: "US",
            zip: "10001",
            products: [{ vid: String(selectedVariant.vid), quantity: 1 }]
          }),
          signal: AbortSignal.timeout(25000)
        });
        const freightResult = await freightResponse.json().catch(() => null);
        if (freightResponse.ok && freightResult?.code === 200 &&
            freightResult?.result !== false && Array.isArray(freightResult?.data)) {
          shippingCheck = {
            checked: true,
            destination: { countryCode: "US", zip: "10001", city: "New York", state: "New York" },
            originCountryCode: "CN",
            quantity: 1,
            options: freightResult.data.map((option) => ({
              method: option.logisticName || null,
              shippingUsd: Number.isFinite(Number(option.logisticPrice)) ? Number(option.logisticPrice) : null,
              estimatedDays: option.logisticAging || null,
              taxesUsd: Number.isFinite(Number(option.taxesFee)) ? Number(option.taxesFee) : null,
              customsFeeUsd: Number.isFinite(Number(option.clearanceOperationFee)) ? Number(option.clearanceOperationFee) : null,
              totalShippingUsd: Number.isFinite(Number(option.totalPostageFee)) ? Number(option.totalPostageFee) : null
            })),
            code: 200
          };
        } else {
          shippingCheck.code = Number.isInteger(freightResult?.code) ? freightResult.code : "CJ_FREIGHT_CALCULATION_FAILED";
          shippingCheck.message = typeof freightResult?.message === "string" ? freightResult.message : "CJ did not return shipping options.";
        }
      } catch {
        shippingCheck.code = "CJ_FREIGHT_REQUEST_FAILED";
        shippingCheck.message = "CJ shipping estimate request failed or timed out.";
      }
    }

    return res.status(200).json({
      ok: true,
      authenticated: true,
      found: true,
      matchedBy: "CJ product page ID",
      suppliedSku,
      countryCode,
      inventoryChecked: inventoryAvailable,
      shippingCheck,
      verification: verifyProduct({
        rawVariant: selectedVariant,
        safeVariant: safeVariants.find(v => v.variantSku === suppliedSku),
        shippingCheck
      }),
      product: {
        productId: product.pid,
        productSku: product.productSku || null,
        name: product.productNameEn || null,
        status: product.status || null,
        image: product.bigImage || null,
        variants: safeVariants
      },
      checkout: "disabled",
      note: "Read-only supplier check. Inventory and prices can change; no order was created."
    });
  } catch {
    return res.status(502).json({
      ok: false,
      authenticated: true,
      code: "CJ_PRODUCT_CHECK_FAILED"
    });
  }
};
