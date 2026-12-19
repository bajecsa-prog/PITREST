const crypto = require("node:crypto");
const cjSubmit = require("../lib/cj-submit");

function safeEqual(a, b) {
  const l = Buffer.from(String(a || "")), r = Buffer.from(String(b || ""));
  return l.length === r.length && l.length > 0 && crypto.timingSafeEqual(l, r);
}

// Admin-only manual retry / tracking sync. Not callable from browsers. Submission still
// requires CJ_ORDER_SUBMISSION_ENABLED=true, so it does nothing while that flag is off.
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false, error: "Method not allowed" }); }
  if (req.headers.origin) return res.status(403).json({ ok: false, error: "Browser origin not allowed" });
  const adminToken = process.env.PETEASE_ADMIN_TOKEN;
  if (!adminToken) return res.status(503).json({ ok: false, error: "ADMIN_ACCESS_NOT_CONFIGURED" });
  const auth = req.headers.authorization || "";
  if (!safeEqual(auth.startsWith("Bearer ") ? auth.slice(7) : "", adminToken)) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  const orderId = req.body && req.body.orderId;
  const action = req.body && req.body.action;
  if (typeof orderId !== "string" || !/^[A-Z0-9-]{10,40}$/i.test(orderId) || !["submit", "sync"].includes(action)) {
    return res.status(400).json({ ok: false, error: "INVALID_REQUEST" });
  }
  try {
    const result = action === "submit" ? await cjSubmit.maybeSubmit(orderId, { manual: true }) : await cjSubmit.syncTracking(orderId);
    return res.status(200).json({ ok: true, result });
  } catch (error) {
    return res.status(502).json({ ok: false, error: "CJ_OPERATION_FAILED" });
  }
};
