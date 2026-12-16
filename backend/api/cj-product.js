module.exports = async function handler(req, res) {
  const allowedOrigin = "https://bajecsa-prog.github.io";
  const origin = req.headers.origin;
  if (origin === allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Cache-Control", "no-store");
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

  const productId = "1777181071063396352";
  const suppliedSku = "CJMY200580801AZ";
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

    // Query stock directly by each variant ID. CJ returns an array of warehouse
    // rows with totalInventoryNum / cjInventoryNum / factoryInventoryNum.
    const variants = variantsResult.data.slice(0, 20);
    const stockResults = await Promise.all(variants.map(async (variant) => {
      if (!variant.vid) return { vid: null, ok: false, rows: [] };
      try {
        const stockUrl = new URL(base + "/product/stock/queryByVid");
        stockUrl.searchParams.set("vid", String(variant.vid));
        const stockResponse = await fetch(stockUrl, {
          method: "GET",
          headers: { "CJ-Access-Token": token },
          signal: AbortSignal.timeout(15000)
        });
        const stockResult = await stockResponse.json().catch(() => null);
        if (!stockResponse.ok || stockResult?.code !== 200 ||
            stockResult?.result === false || !Array.isArray(stockResult?.data)) {
          return { vid: String(variant.vid), ok: false, rows: [] };
        }
        return { vid: String(variant.vid), ok: true, rows: stockResult.data };
      } catch {
        return { vid: String(variant.vid), ok: false, rows: [] };
      }
    }));
    const stockByVid = new Map(stockResults.map((entry) => [entry.vid, entry]));
    const inventoryAvailable = variants.length > 0 &&
      stockResults.length === variants.length &&
      stockResults.every((entry) => entry.ok);

    const safeVariants = variants.map((variant) => {
      const stock = stockByVid.get(String(variant.vid));
      return {
        variantSku: variant.variantSku || null,
        variantName: variant.variantNameEn || null,
        variantKey: variant.variantKey || null,
        variantId: variant.vid || null,
        priceUsd: Number.isFinite(Number(variant.variantSellPrice)) ? Number(variant.variantSellPrice) : null,
        inventoryByCountry: (stock?.rows || []).map((item) => ({
          countryCode: item.countryCode || null,
          warehouse: item.areaEn || null,
          totalInventory: Number.isFinite(Number(item.totalInventoryNum)) ? Number(item.totalInventoryNum) : null,
          cjInventory: Number.isFinite(Number(item.cjInventoryNum)) ? Number(item.cjInventoryNum) : null,
          factoryInventory: Number.isFinite(Number(item.factoryInventoryNum)) ? Number(item.factoryInventoryNum) : null
        }))
      };
    });

    return res.status(200).json({
      ok: true,
      authenticated: true,
      found: true,
      matchedBy: "CJ product page ID",
      suppliedSku,
      countryCode,
      inventoryChecked: inventoryAvailable,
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
