const crypto = require("node:crypto");

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const adminToken = process.env.PETEASE_ADMIN_TOKEN;
  if (!adminToken) {
    return res.status(503).json({ ok: false, error: "ADMIN_STATUS_ACCESS_NOT_CONFIGURED" });
  }

  const suppliedToken = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.slice(7)
    : "";
  if (!safeEqual(suppliedToken, adminToken)) {
    return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  }

  const orderId = typeof req.query?.orderId === "string" ? req.query.orderId.trim() : "";
  if (!orderId || orderId.length > 200 || !/^[A-Za-z0-9_-]+$/.test(orderId)) {
    return res.status(400).json({ ok: false, error: "INVALID_ORDER_ID" });
  }

  const apiKey = process.env.CJ_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ ok: false, error: "CJ_API_KEY_MISSING" });
  }

  const base = "https://developers.cjdropshipping.com/api2.0/v1";

  try {
    const authResponse = await fetch(base + "/authentication/getAccessToken", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey }),
      signal: AbortSignal.timeout(10000)
    });
    const auth = await authResponse.json().catch(() => null);
    const accessToken = auth?.data?.accessToken;
    if (!authResponse.ok || auth?.code !== 200 || auth?.result === false ||
        typeof accessToken !== "string" || !accessToken) {
      return res.status(502).json({ ok: false, error: "CJ_AUTH_FAILED" });
    }

    const url = new URL(base + "/shopping/order/getOrderDetail");
    url.searchParams.set("orderId", orderId);
    const response = await fetch(url, {
      method: "GET",
      headers: { "CJ-Access-Token": accessToken },
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.code !== 200 || result?.result === false || !result?.data) {
      return res.status(502).json({
        ok: false,
        error: "CJ_ORDER_LOOKUP_FAILED",
        code: Number.isInteger(result?.code) ? result.code : null
      });
    }

    const order = result.data;
    const trackingUrl = typeof order.trackingUrl === "string" &&
      /^https:\/\//i.test(order.trackingUrl) ? order.trackingUrl : null;

    return res.status(200).json({
      ok: true,
      order: {
        orderId: order.orderId || null,
        orderNumber: order.orderNum || null,
        status: order.orderStatus || null,
        subStatus: order.subStatus || null,
        shippingMethod: order.logisticName || null,
        trackingNumber: order.trackNumber || null,
        trackingProvider: order.trackingProvider || null,
        trackingUrl,
        createdAt: order.createDate || null,
        paidAt: order.paymentDate || null,
        isSandbox: Number(order.isSandbox) === 1
      }
    });
  } catch {
    return res.status(502).json({ ok: false, error: "CJ_ORDER_LOOKUP_UNAVAILABLE" });
  }
};
