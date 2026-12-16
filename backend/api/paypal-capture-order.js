const crypto = require("node:crypto");
let cachedToken = null;
let tokenExpiresAt = 0;

async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiresAt - 60000) return cachedToken;
  const id = process.env.PAYPAL_SANDBOX_CLIENT_ID;
  const secret = process.env.PAYPAL_SANDBOX_CLIENT_SECRET;
  if (!id || !secret || process.env.PAYPAL_SANDBOX_ENABLED !== "true") {
    throw new Error("PAYPAL_SANDBOX_NOT_CONFIGURED");
  }
  const response = await fetch("https://api-m.sandbox.paypal.com/v1/oauth2/token", {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(id + ":" + secret).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(10000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.access_token) throw new Error("PAYPAL_AUTH_FAILED");
  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + Number(data.expires_in || 300) * 1000;
  return cachedToken;
}

module.exports = async function handler(req, res) {
  const allowedOrigins = ["https://bajecsa-prog.github.io", "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app"];
  const origin = req.headers.origin;
  if (allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  if (!allowedOrigins.includes(origin)) return res.status(403).json({ ok: false, error: "Origin not allowed" });

  const orderId = req.body?.orderId;
  if (typeof orderId !== "string" || !/^[A-Z0-9-]{10,40}$/i.test(orderId)) {
    return res.status(400).json({ ok: false, error: "Invalid order ID" });
  }

  try {
    const token = await getAccessToken();
    const base = "https://api-m.sandbox.paypal.com";
    const checkResponse = await fetch(base + "/v2/checkout/orders/" + encodeURIComponent(orderId), {
      headers: { Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(12000)
    });
    const order = await checkResponse.json().catch(() => null);
    const unit = order?.purchase_units?.[0];
    const amount = Number(unit?.amount?.value);
    const item = unit?.items?.[0];
    const quantity = Number(item?.quantity);
    const expectedAmount = Number.isInteger(quantity) && quantity >= 1 && quantity <= 10
      ? Number((17.99 * quantity).toFixed(2)) : NaN;
    if (!checkResponse.ok || order?.intent !== "CAPTURE" || order?.status !== "APPROVED" ||
        unit?.reference_id !== "petease-roller" ||
        unit?.custom_id !== "PETEASE-SANDBOX-ROLLER" ||
        unit?.amount?.currency_code !== "USD" ||
        !Number.isFinite(expectedAmount) || amount !== expectedAmount ||
        item?.sku !== "CJMY200580801AZ" ||
        Number(item?.unit_amount?.value) !== 17.99 ||
        item?.unit_amount?.currency_code !== "USD") {
      return res.status(400).json({ ok: false, error: "PAYPAL_ORDER_VALIDATION_FAILED" });
    }

    const captureResponse = await fetch(base + "/v2/checkout/orders/" + encodeURIComponent(orderId) + "/capture", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "PayPal-Request-Id": "petease-capture-" + orderId
      },
      body: "{}",
      signal: AbortSignal.timeout(15000)
    });
    const capture = await captureResponse.json().catch(() => null);
    if (!captureResponse.ok || capture?.status !== "COMPLETED") {
      return res.status(502).json({ ok: false, error: "PAYPAL_CAPTURE_FAILED", debugId: capture?.debug_id || null });
    }
    return res.status(200).json({
      ok: true,
      sandbox: true,
      status: capture.status,
      orderId: capture.id,
      message: "Sandbox test payment completed. No real money was collected."
    });
  } catch (error) {
    const code = error?.message === "PAYPAL_SANDBOX_NOT_CONFIGURED" ? error.message : "PAYPAL_SANDBOX_REQUEST_FAILED";
    return res.status(503).json({ ok: false, error: code });
  }
};
