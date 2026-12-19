const crypto = require("node:crypto");
const db = require("../lib/db");

function safeEqual(left, right) {
  const a = Buffer.from(typeof left === "string" ? left : "");
  const b = Buffer.from(typeof right === "string" ? right : "");
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  if (req.headers.origin) {
    return res.status(403).json({ ok: false, error: "Browser origin not allowed" });
  }

  const adminToken = process.env.PETEASE_ADMIN_TOKEN;
  const authorization = req.headers.authorization;
  const suppliedToken = typeof authorization === "string" && authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";
  if (!adminToken || adminToken.length < 32 || !safeEqual(suppliedToken, adminToken)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const orderId = typeof req.query?.orderId === "string" ? req.query.orderId.trim() : "";
  if (!/^[A-Z0-9-]{10,40}$/i.test(orderId)) {
    return res.status(400).json({ ok: false, error: "Invalid order ID" });
  }

  try {
    const result = await db.query(
      `SELECT o.paypal_order_id, o.sku, o.quantity, o.currency, o.amount,
              o.payment_status, o.supplier_status, o.created_at, o.updated_at, o.captured_at,
              c.status AS cj_status, c.attempts AS cj_attempts, c.last_error_code AS cj_error_code,
              c.cj_order_id, c.tracking_number AS cj_tracking_number
       FROM petease_sandbox_orders o
       LEFT JOIN petease_sandbox_cj_orders c ON c.order_id = o.id
       WHERE o.paypal_order_id = $1`,
      [orderId]
    );
    const order = result.rows[0];
    if (!order) return res.status(404).json({ ok: false, error: "SANDBOX_ORDER_NOT_FOUND" });

    // Explicit response allowlist: no address, email, phone, payment instrument,
    // provider access token, capture ID, or raw event payload is returned.
    return res.status(200).json({
      ok: true,
      sandbox: true,
      order: {
        orderId: order.paypal_order_id,
        sku: order.sku,
        quantity: Number(order.quantity),
        currency: order.currency,
        amount: String(order.amount),
        paymentStatus: order.payment_status,
        supplierStatus: order.supplier_status,
        createdAt: order.created_at || null,
        updatedAt: order.updated_at || null,
        capturedAt: order.captured_at || null,
        cj: order.cj_status ? {
          status: order.cj_status,
          attempts: Number(order.cj_attempts),
          errorCode: order.cj_error_code || null,
          orderId: order.cj_order_id || null,
          trackingNumber: order.cj_tracking_number || null
        } : null
      }
    });
  } catch (error) {
    const code = error?.message === "DATABASE_URL_NOT_CONFIGURED"
      ? error.message
      : "SANDBOX_ORDER_STATUS_UNAVAILABLE";
    return res.status(503).json({ ok: false, error: code });
  }
};
