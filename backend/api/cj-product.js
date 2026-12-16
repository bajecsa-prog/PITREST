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
    const variants = Array.isArray(product.variants) ? product.variants : [];
    const safeVariants = variants.map((variant) => ({
      variantSku: variant.variantSku || null,
      variantName: variant.variantNameEn || null,
      variantKey: variant.variantKey || null,
      variantId: variant.vid || null,
      priceUsd: Number.isFinite(Number(variant.variantSellPrice)) ? Number(variant.variantSellPrice) : null,
      inventoryByCountry: (Array.isArray(variant.inventories) ? variant.inventories : []).map((item) => ({
        countryCode: item.countryCode || null,
        totalInventory: Number.isFinite(Number(item.totalInventory)) ? Number(item.totalInventory) : null,
        cjInventory: Number.isFinite(Number(item.cjInventory)) ? Number(item.cjInventory) : null,
        verifiedWarehouse: item.verifiedWarehouse ?? null
      }))
    }));

    return res.status(200).json({
      ok: true,
      authenticated: true,
      found: true,
      matchedBy: "CJ product page ID",
      suppliedSku,
      countryCode,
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
