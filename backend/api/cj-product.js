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
  if (!apiKey) {
    return res.status(503).json({ ok: false, code: "CJ_API_KEY_MISSING" });
  }

  const base = "https://developers.cjdropshipping.com/api2.0/v1";
  const sku = "CJMY200580801AZ";
  const countryCode = "US";

  try {
    const authResponse = await fetch(base + "/authentication/getAccessToken", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey }),
      signal: AbortSignal.timeout(15000)
    });
    const auth = await authResponse.json().catch(() => null);
    const token = auth?.data?.accessToken;

    if (!authResponse.ok || !(auth?.code === 200 || auth?.code === 0) ||
        auth?.result === false || typeof token !== "string" || !token) {
      return res.status(502).json({
        ok: false,
        code: Number.isInteger(auth?.code) ? auth.code : "CJ_AUTH_FAILED"
      });
    }

    const headers = { "CJ-Access-Token": token };
    async function queryProduct(parameter) {
      const url = new URL(base + "/product/query");
      url.searchParams.set(parameter, sku);
      url.searchParams.set("countryCode", countryCode);
      const response = await fetch(url, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(15000)
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !(body?.code === 200 || body?.code === 0) ||
          body?.result === false || !body?.data?.pid) {
        return null;
      }
      return body.data;
    }

    // First treat the supplied code as a product SKU, then as a variant SKU.
    let product = await queryProduct("productSku");
    if (!product) product = await queryProduct("variantSku");

    if (!product) {
      return res.status(404).json({
        ok: false,
        authenticated: true,
        found: false,
        sku,
        countryCode,
        code: "CJ_PRODUCT_NOT_FOUND",
        message: "CJ did not return a visible product for this SKU."
      });
    }

    const variants = Array.isArray(product.variants) ? product.variants : [];
    const safeVariants = variants.map((variant) => {
      const inventories = Array.isArray(variant.inventories) ? variant.inventories : [];
      return {
        variantSku: variant.variantSku || null,
        variantName: variant.variantNameEn || null,
        variantKey: variant.variantKey || null,
        variantId: variant.vid || null,
        priceUsd: Number.isFinite(Number(variant.variantSellPrice))
          ? Number(variant.variantSellPrice)
          : null,
        inventoryByCountry: inventories.map((item) => ({
          countryCode: item.countryCode || null,
          totalInventory: Number.isFinite(Number(item.totalInventory))
            ? Number(item.totalInventory)
            : null,
          cjInventory: Number.isFinite(Number(item.cjInventory))
            ? Number(item.cjInventory)
            : null,
          verifiedWarehouse: item.verifiedWarehouse ?? null
        }))
      };
    });

    return res.status(200).json({
      ok: true,
      authenticated: true,
      found: true,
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
      authenticated: false,
      code: "CJ_PRODUCT_CHECK_FAILED"
    });
  }
};
