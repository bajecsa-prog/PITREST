const db = require("../lib/db");
const { fromPayPalShipping } = require("../lib/shipping-address");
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
  const allowedOrigins = [
    "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app"
  ];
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
    const stored = await db.query(
      "SELECT id, sku, quantity, currency, amount, payment_status, paypal_capture_id FROM petease_sandbox_orders WHERE paypal_order_id = $1",
      [orderId]
    );
    const savedOrder = stored.rows[0];
    if (!savedOrder) return res.status(404).json({ ok: false, error: "SANDBOX_ORDER_NOT_FOUND" });
    if (savedOrder.payment_status === "refunded") {
      return res.status(409).json({
        ok: false,
        sandbox: true,
        status: "REFUNDED",
        error: "SANDBOX_ORDER_ALREADY_REFUNDED",
        message: "This Sandbox order has already been refunded and cannot be captured again."
      });
    }
    if (savedOrder.payment_status === "completed") {
      return res.status(200).json({
        ok: true,
        sandbox: true,
        status: "COMPLETED",
        orderId,
        captureId: savedOrder.paypal_capture_id,
        message: "Sandbox test payment was already recorded. No real money was collected."
      });
    }
    if (savedOrder.sku !== "CJMY200580801AZ" || savedOrder.currency !== "USD") {
      return res.status(400).json({ ok: false, error: "STORED_ORDER_VALIDATION_FAILED" });
    }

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
    const expectedAmount = Number((17.99 * Number(savedOrder.quantity)).toFixed(2));
    if (!checkResponse.ok ||
        !["APPROVED", "COMPLETED"].includes(order?.status) ||
        order?.intent !== "CAPTURE" ||
        unit?.reference_id !== "petease-roller" ||
        unit?.custom_id !== "PETEASE-SANDBOX-ROLLER" ||
        unit?.amount?.currency_code !== "USD" ||
        !Number.isInteger(quantity) || quantity !== Number(savedOrder.quantity) ||
        amount !== expectedAmount || amount !== Number(savedOrder.amount) ||
        item?.sku !== savedOrder.sku ||
        Number(item?.unit_amount?.value) !== 17.99 ||
        item?.unit_amount?.currency_code !== "USD") {
      return res.status(400).json({ ok: false, error: "PAYPAL_ORDER_VALIDATION_FAILED" });
    }

    const shipping = fromPayPalShipping(unit);
    if (order.status === "APPROVED" && !shipping.ok) {
      return res.status(400).json({ ok: false, error: "SHIPPING_ADDRESS_INVALID", reasons: shipping.errors });
    }

    let capture = order;
    if (order.status === "APPROVED") {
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
      capture = await captureResponse.json().catch(() => null);
      if (!captureResponse.ok || capture?.status !== "COMPLETED") {
        return res.status(502).json({ ok: false, error: "PAYPAL_CAPTURE_FAILED", debugId: capture?.debug_id || null });
      }
    }

    const captureRecord = capture?.purchase_units?.[0]?.payments?.captures?.find(item => item.status === "COMPLETED");
    const captureId = captureRecord?.id;
    if (!captureId) return res.status(502).json({ ok: false, error: "PAYPAL_CAPTURE_ID_MISSING" });

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query(
        `UPDATE petease_sandbox_orders
         SET payment_status = 'completed', paypal_capture_id = $2, captured_at = NOW(), updated_at = NOW()
         WHERE paypal_order_id = $1 AND payment_status IN ('created', 'approved', 'completed')
         RETURNING id`,
        [orderId, captureId]
      );
      const orderRowId = updated.rows[0]?.id || savedOrder.id;
      if (shipping.ok) {
        const a = shipping.address;
        await client.query(
          `INSERT INTO petease_sandbox_order_addresses
            (order_id, full_name, line1, line2, city, state, postal_code, country_code)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (order_id) DO NOTHING`,
          [orderRowId, a.fullName, a.line1, a.line2 || null, a.city, a.state, a.postalCode, a.countryCode]
        );
      }
      await client.query(
        `INSERT INTO petease_sandbox_order_events (order_id, provider_event_id, event_type, summary)
         VALUES ($1, $2, 'sandbox.payment.completed', $3::jsonb)
         ON CONFLICT (provider_event_id) DO NOTHING`,
        [orderRowId, "paypal-capture-" + captureId, JSON.stringify({
          status: "COMPLETED",
          currency: "USD",
          amount: expectedAmount.toFixed(2),
          captureId,
          addressStored: shipping.ok
        })]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    return res.status(200).json({
      ok: true,
      sandbox: true,
      status: "COMPLETED",
      orderId,
      captureId,
      message: "Sandbox test payment completed. No real money was collected."
    });
  } catch (error) {
    const code = error?.message === "PAYPAL_SANDBOX_NOT_CONFIGURED" ? error.message :
      error?.message === "DATABASE_URL_NOT_CONFIGURED" ? error.message :
      "SANDBOX_CAPTURE_OR_STORAGE_FAILED";
    return res.status(503).json({ ok: false, error: code });
  }
};
