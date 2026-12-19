module.exports = function handler(req, res) {
  const origin = req.headers.origin;
  const allowedOrigins = ["https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app"];
  if (!allowedOrigins.includes(origin)) {
    return res.status(403).json({ ok: false, error: "Origin not allowed" });
  }
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const clientId = process.env.PAYPAL_SANDBOX_CLIENT_ID;
  const secret = process.env.PAYPAL_SANDBOX_CLIENT_SECRET;
  const enabled = process.env.PAYPAL_SANDBOX_ENABLED === "true" &&
    typeof clientId === "string" && clientId.length > 0 &&
    typeof secret === "string" && secret.length > 0;
  return res.status(200).json({
    ok: true,
    enabled,
    environment: "sandbox",
    clientId: enabled ? clientId : null,
    currency: "USD",
    message: enabled ? "Sandbox checkout is configured." : "Sandbox credentials are not configured."
  });
};
