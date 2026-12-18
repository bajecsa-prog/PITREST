const crypto = require("node:crypto");
const db = require("../lib/db");
let cachedToken = null;
let tokenExpiresAt = 0;

async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiresAt - 60000) return cachedToken;
  const id = process.env.PAYPAL_SANDBOX_CLIENT_ID;
  const secret = process.env.PAYPAL_SANDBOX_CLIENT_SECRET;
  if (!id || !secret || process.env.PAYPAL_SANDBOX_ENABLED !== "true") {
    throw new Error("PAYPAL_SANDBOX_NOT_CONFIGURED");
  }
  const credentials = Buffer.from(id + ":" + secret).toString("base64");
  const response = await fetch("https://api-m.sandbox.paypal.com/v1/oauth2/token", {
    method: "POST",
    headers: {
      Authorization: "Basic " + credentials,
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

  const quantity = Number(req.body?.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
    return res.status(400).json({ ok: false, error: "Invalid quantity" });
  }

  try {
    const token = await getAccessToken();
    const amount = (17.99 * quantity).toFixed(2);
    const response = await fetch("https://api-m.sandbox.paypal.com/v2/checkout/orders", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "PayPal-Request-Id": crypto.randomUUID()
      },
      body: JSON.stringify({
        intent: "CAPTURE",
        payment_source: {
          paypal: { experience_context: { shipping_preference: "GET_FROM_FILE", user_action: "PAY_NOW" } }
        },
        purchase_units: [{
          reference_id: "petease-roller",
          custom_id: "PETEASE-SANDBOX-ROLLER",
          description: "PetEase 2-in-1 Hair Removal Roller (sandbox test)",
          amount: {
            currency_code: "USD",
            value: amount,
            breakdown: { item_total: { currency_code: "USD", value: amount } }
          },
          items: [{
            name: "PetEase 2-in-1 Hair Removal Roller",
            sku: "CJMY200580801AZ",
            quantity: String(quantity),
            unit_amount: { currency_code: "USD", value: "17.99" },
            category: "PHYSICAL_GOODS"
          }]
        }]
      }),
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.id) {
      return res.status(502).json({ ok: false, error: "PAYPAL_ORDER_CREATE_FAILED", debugId: data?.debug_id || null });
    }

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO petease_sandbox_orders
          (paypal_order_id, sku, quantity, currency, amount, payment_status, supplier_status)
         VALUES ($1, 'CJMY200580801AZ', $2, 'USD', $3, 'created', 'not_submitted')
         ON CONFLICT (paypal_order_id) DO NOTHING
         RETURNING id`,
        [data.id, quantity, amount]
      );
      const order = inserted.rows[0] || (await client.query(
        "SELECT id FROM petease_sandbox_orders WHERE paypal_order_id = $1",
        [data.id]
      )).rows[0];
      if (!order) throw new Error("SANDBOX_ORDER_NOT_STORED");
      if (inserted.rows[0]) {
        await client.query(
          `INSERT INTO petease_sandbox_order_events (order_id, provider_event_id, event_type, summary)
           VALUES ($1, $2, 'sandbox.order.created', $3::jsonb)`,
          [order.id, "paypal-order-created-" + data.id, JSON.stringify({ quantity, amount, currency: "USD" })]
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    return res.status(200).json({ ok: true, orderId: data.id, sandbox: true });
  } catch (error) {
    const code = error?.message === "PAYPAL_SANDBOX_NOT_CONFIGURED" ? error.message :
      error?.message === "DATABASE_URL_NOT_CONFIGURED" ? error.message :
      "SANDBOX_ORDER_STORAGE_OR_PAYPAL_FAILED";
    return res.status(503).json({ ok: false, error: code });
  }
};
