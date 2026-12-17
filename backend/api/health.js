module.exports = function handler(req, res) {
  const allowedOrigins = new Set([
    "https://bajecsa-prog.github.io",
    "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app"
  ]);
  const origin = req.headers.origin;

  if (allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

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

  return res.status(200).json({
    ok: true,
    service: "petease-api",
    checkout: "disabled",
    supplierIntegration: "read-only"
  });
};
