const crypto = require("node:crypto");
const db = require("../lib/db");

let cachedToken = null;
let tokenExpiresAt = 0;

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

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
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  // This is a server/admin operation, never a browser storefront action.
  if (req.headers.origin) {
    return res.status(403).json({ ok: false, error: "Browser origin not allowed" });
  }

  const configuredAdminToken = process.env.PETEASE_ADMIN_TOKEN;
  const authorization = req.headers.authorization;
  const suppliedToken = typeof authorization === "string" && authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";
  if (!configuredAdminToken || configuredAdminToken.length < 32 ||
      !safeEqual(suppliedToken, configuredAdminToken)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  // Separate opt-in prevents a configured admin token alone from enabling refunds.
  if (process.env.PAYPAL_SANDBOX_ENABLED !== "true" ||
      process.env.PAYPAL_SANDBOX_REFUNDS_ENABLED !== "true" ||
      !process.env.PAYPAL_SANDBOX_CLIENT_ID ||
      !process.env.PAYPAL_SANDBOX_CLIENT_SECRET) {
    return res.status(503).json({ ok: false, error: "SANDBOX_REFUNDS_NOT_CONFIGURED" });
  }

  const orderId = req.body?.orderId;
  if (typeof orderId !== "string" || !/^[A-Z0-9-]{10,40}$/i.test(orderId)) {
    return res.status(400).json({ ok: false, error: "Invalid order ID" });
  }

  try {
    const stored = await db.query(
      `SELECT id, sku, quantity, currency, amount, payment_status, paypal_capture_id
       FROM petease_sandbox_orders WHERE paypal_order_id = $1`,
      [orderId]
    );
    const order = stored.rows[0];
    if (!order) return res.status(404).json({ ok: false, error: "SANDBOX_ORDER_NOT_FOUND" });

    if (order.payment_status === "refunded") {
      const previous = await db.query(
        `SELECT summary->>'refundId' AS refund_id
         FROM petease_sandbox_order_events
         WHERE order_id = $1 AND event_type = 'sandbox.payment.refunded'
         ORDER BY created_at DESC LIMIT 1`,
        [order.id]
      );
      return res.status(200).json({
        ok: true,
        sandbox: true,
        status: "REFUNDED",
        alreadyRefunded: true,
        refundId: previous.rows[0]?.refund_id || null
      });
    }

    if (order.payment_status !== "completed") {
      return res.status(409).json({ ok: false, error: "ORDER_NOT_REFUNDABLE" });
    }

    const quantity = Number(order.quantity);
    const expectedAmount = Number((17.99 * quantity).toFixed(2));
    if (order.sku !== "CJMY200580801AZ" ||
        order.currency !== "USD" ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 10 ||
        Number(order.amount) !== expectedAmount ||
        typeof order.paypal_capture_id !== "string" ||
        !/^[A-Z0-9]{10,40}$/i.test(order.paypal_capture_id)) {
      return res.status(422).json({ ok: false, error: "STORED_ORDER_VALIDATION_FAILED" });
    }

    const token = await getAccessToken();
    const captureId = order.paypal_capture_id;
    // Deterministic request ID means a retry cannot create a second refund.
    const requestId = "petease-refund-" + captureId;
    const refundResponse = await fetch(
      "https://api-m.sandbox.paypal.com/v2/payments/captures/" +
        encodeURIComponent(captureId) + "/refund",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          "PayPal-Request-Id": requestId,
          Prefer: "return=representation"
        },
        body: "{}",
        signal: AbortSignal.timeout(15000)
      }
    );
    const refund = await refundResponse.json().catch(() => null);
    const refundAmount = Number(refund?.amount?.value);
    if (!refundResponse.ok ||
        typeof refund?.id !== "string" ||
        !/^[A-Z0-9-]{5,40}$/i.test(refund.id) ||
        !["COMPLETED", "PENDING"].includes(refund.status) ||
        refundAmount !== expectedAmount ||
        refund?.amount?.currency_code !== "USD") {
      return res.status(502).json({
        ok: false,
        error: "PAYPAL_SANDBOX_REFUND_FAILED",
        debugId: refund?.debug_id || null
      });
    }

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      if (refund.status === "COMPLETED") {
        await client.query(
          `UPDATE petease_sandbox_orders
           SET payment_status = 'refunded', updated_at = NOW()
           WHERE id = $1 AND payment_status = 'completed'`,
          [order.id]
        );
      }
      await client.query(
        `INSERT INTO petease_sandbox_order_events
          (order_id, provider_event_id, event_type, summary)
         VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (provider_event_id) DO NOTHING`,
        [
          order.id,
          "paypal-refund-" + refund.id,
          refund.status === "COMPLETED" ? "sandbox.payment.refunded" : "sandbox.payment.refund_pending",
          JSON.stringify({
            refundId: refund.id,
            captureId,
            amount: expectedAmount.toFixed(2),
            currency: "USD",
            status: refund.status,
            sandbox: true
          })
        ]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    if (refund.status === "PENDING") {
      return res.status(202).json({
        ok: true,
        sandbox: true,
        status: "PENDING",
        refundId: refund.id,
        message: "PayPal accepted the Sandbox refund request; it is not yet recorded as completed."
      });
    }
    return res.status(200).json({
      ok: true,
      sandbox: true,
      status: "REFUNDED",
      refundId: refund.id,
      message: "Sandbox refund completed. No real money was returned."
    });
  } catch (error) {
    const code = error?.message === "PAYPAL_SANDBOX_NOT_CONFIGURED" ? error.message :
      error?.message === "DATABASE_URL_NOT_CONFIGURED" ? error.message :
      "SANDBOX_REFUND_OR_STORAGE_FAILED";
    return res.status(503).json({ ok: false, error: code });
  }
};
