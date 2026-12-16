module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  // Intentionally fail closed until payment verification, order storage,
  // inventory checks, and CJ supplier fulfillment are implemented and tested.
  return res.status(503).json({
    ok: false,
    code: "CHECKOUT_NOT_CONFIGURED",
    message: "PetEase checkout is not open yet."
  });
};
