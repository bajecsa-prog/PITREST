const db = require("../lib/db");
const { fromPayPalShipping, cleanEmail } = require("../lib/shipping-address");
const cjSubmit = require("../lib/cj-submit");
const { storeOrderAddress } = require("../lib/order-address");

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

async function readRawBody(req) {
  // If the platform already consumed the stream, exact bytes are gone and the
  // signature cannot be verified. Use a raw Buffer/string body if provided, else fail closed.
  if (req.readableEnded === true) {
    if (Buffer.isBuffer(req.body)) return req.body.toString("utf8");
    if (typeof req.body === "string") return req.body;
    throw new Error("WEBHOOK_RAW_BODY_UNAVAILABLE");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new Error("WEBHOOK_BODY_TOO_LARGE");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function buildVerificationBody(headers, rawBody, webhookId) {
  // Preserve the exact event bytes inside webhook_event: PayPal warns that
  // parsing and re-stringifying can invalidate postback signature verification.
  return "{" + [
    '"auth_algo":' + JSON.stringify(headers["paypal-auth-algo"]),
    '"cert_url":' + JSON.stringify(headers["paypal-cert-url"]),
    '"transmission_id":' + JSON.stringify(headers["paypal-transmission-id"]),
    '"transmission_sig":' + JSON.stringify(headers["paypal-transmission-sig"]),
    '"transmission_time":' + JSON.stringify(headers["paypal-transmission-time"]),
    '"webhook_id":' + JSON.stringify(webhookId),
    '"webhook_event":' + rawBody
  ].join(",") + "}";
}

function captureIdFromRefundEvent(refund) {
  const link = Array.isArray(refund?.links)
    ? refund.links.find(item => item?.rel === "up" && typeof item.href === "string")
    : null;
  if (!link) return null;

  try {
    const url = new URL(link.href);
    if (!["api.sandbox.paypal.com", "api-m.sandbox.paypal.com"].includes(url.hostname)) return null;
    const match = url.pathname.match(/^\/v2\/payments\/captures\/([A-Z0-9]{10,40})$/i);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

async function recordRefundEvent(event, token) {
  const refundId = event.resource?.id;
  const captureId = captureIdFromRefundEvent(event.resource);
  if (event.resource?.status !== "COMPLETED" ||
      typeof refundId !== "string" || !/^[A-Z0-9-]{5,40}$/i.test(refundId) ||
      !captureId) {
    return { status: 400, body: { ok: false, error: "REFUND_EVENT_INVALID" } };
  }

  // Fetch the refund by its ID from the fixed Sandbox API host. Never fetch
  // event-provided URLs; those are parsed only to extract the related capture ID.
  const response = await fetch(
    "https://api-m.sandbox.paypal.com/v2/payments/refunds/" + encodeURIComponent(refundId),
    { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(12000) }
  );
  const refund = await response.json().catch(() => null);
  const confirmedCaptureId = Array.isArray(refund?.links)
    ? captureIdFromRefundEvent({ links: refund.links })
    : null;

  if (!response.ok || refund?.id !== refundId || refund?.status !== "COMPLETED" ||
      confirmedCaptureId !== captureId ||
      Number(refund?.amount?.value) !== Number(event.resource?.amount?.value) ||
      refund?.amount?.currency_code !== "USD" ||
      event.resource?.amount?.currency_code !== "USD") {
    return { status: 422, body: { ok: false, error: "REFUND_EVENT_VALIDATION_FAILED" } };
  }

  const stored = await db.query(
    `SELECT id, sku, quantity, currency, amount, payment_status
     FROM petease_sandbox_orders WHERE paypal_capture_id = $1`,
    [captureId]
  );
  const order = stored.rows[0];
  const quantity = Number(order?.quantity);
  const expected = order ? Number((17.99 * quantity).toFixed(2)) : NaN;
  const totalRefunded = Number(refund?.seller_payable_breakdown?.total_refunded_amount?.value);
  const totalRefundedCurrency = refund?.seller_payable_breakdown?.total_refunded_amount?.currency_code;
  if (!order || order.sku !== "CJMY200580801AZ" || order.currency !== "USD" ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 10 ||
      Number(order.amount) !== expected ||
      totalRefundedCurrency !== "USD" || !Number.isFinite(totalRefunded) ||
      totalRefunded < 0 || totalRefunded > expected) {
    return { status: 422, body: { ok: false, error: "REFUND_ORDER_VALIDATION_FAILED" } };
  }

  const fullyRefunded = totalRefunded === expected;
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO petease_sandbox_order_events
        (order_id, provider_event_id, event_type, summary)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (provider_event_id) DO NOTHING`,
      [
        order.id,
        event.id,
        event.event_type,
        JSON.stringify({
          refundId,
          captureId,
          refundAmount: Number(refund.amount.value).toFixed(2),
          totalRefunded: totalRefunded.toFixed(2),
          currency: "USD",
          status: "COMPLETED",
          fullyRefunded,
          verified: true
        })
      ]
    );
    if (fullyRefunded) {
      await client.query(
        `UPDATE petease_sandbox_orders
         SET payment_status = 'refunded', updated_at = NOW()
         WHERE id = $1 AND payment_status IN ('completed', 'refunded')`,
        [order.id]
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  return {
    status: 200,
    body: {
      ok: true,
      verified: true,
      sandbox: true,
      refunded: fullyRefunded,
      partialRefund: !fullyRefunded
    }
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false });
  }

  if (process.env.PAYPAL_SANDBOX_ENABLED !== "true" ||
      !process.env.PAYPAL_SANDBOX_WEBHOOK_ID ||
      !process.env.PAYPAL_SANDBOX_CLIENT_ID ||
      !process.env.PAYPAL_SANDBOX_CLIENT_SECRET) {
    return res.status(503).json({ ok: false, error: "SANDBOX_WEBHOOK_NOT_CONFIGURED" });
  }

  try {
    const rawBody = await readRawBody(req);
    let event;
    try { event = JSON.parse(rawBody); } catch { return res.status(400).json({ ok: false }); }
    if (!event || typeof event.id !== "string" || typeof event.event_type !== "string") {
      return res.status(400).json({ ok: false });
    }

    const headers = req.headers;
    const signatureHeaders = [
      headers["paypal-auth-algo"],
      headers["paypal-cert-url"],
      headers["paypal-transmission-id"],
      headers["paypal-transmission-sig"],
      headers["paypal-transmission-time"]
    ];
    if (signatureHeaders.some(value => typeof value !== "string" || !value)) {
      return res.status(400).json({ ok: false, error: "WEBHOOK_HEADERS_MISSING" });
    }

    const token = await getAccessToken();
    const verifyResponse = await fetch(
      "https://api-m.sandbox.paypal.com/v1/notifications/verify-webhook-signature",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json"
        },
        body: buildVerificationBody(headers, rawBody, process.env.PAYPAL_SANDBOX_WEBHOOK_ID),
        signal: AbortSignal.timeout(12000)
      }
    );
    const verifyResult = await verifyResponse.json().catch(() => null);
    if (!verifyResponse.ok || verifyResult?.verification_status !== "SUCCESS") {
      return res.status(401).json({ ok: false, error: "WEBHOOK_SIGNATURE_INVALID" });
    }

    if (event.event_type === "PAYMENT.CAPTURE.REFUNDED") {
      const result = await recordRefundEvent(event, token);
      return res.status(result.status).json(result.body);
    }

    // Only a verified, completed Sandbox capture can mark an order paid.
    if (event.event_type !== "PAYMENT.CAPTURE.COMPLETED") {
      return res.status(200).json({ ok: true, ignored: true });
    }
    const captureId = event.resource?.id;
    const orderId = event.resource?.supplementary_data?.related_ids?.order_id;
    if (event.resource?.status !== "COMPLETED" ||
        typeof captureId !== "string" || typeof orderId !== "string") {
      return res.status(400).json({ ok: false, error: "CAPTURE_EVENT_INVALID" });
    }

    const orderResponse = await fetch(
      "https://api-m.sandbox.paypal.com/v2/checkout/orders/" + encodeURIComponent(orderId),
      { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(12000) }
    );
    const paypalOrder = await orderResponse.json().catch(() => null);
    const unit = paypalOrder?.purchase_units?.[0];
    const capture = unit?.payments?.captures?.find(item => item.id === captureId && item.status === "COMPLETED");
    const item = unit?.items?.[0];
    const quantity = Number(item?.quantity);
    const amount = Number(unit?.amount?.value);
    const stored = await db.query(
      "SELECT id, sku, quantity, currency, amount FROM petease_sandbox_orders WHERE paypal_order_id = $1",
      [orderId]
    );
    const saved = stored.rows[0];
    const expected = saved ? Number((17.99 * Number(saved.quantity)).toFixed(2)) : NaN;
    if (!orderResponse.ok || paypalOrder?.status !== "COMPLETED" ||
        paypalOrder?.intent !== "CAPTURE" ||
        !saved || saved.sku !== "CJMY200580801AZ" || saved.currency !== "USD" ||
        unit?.reference_id !== "petease-roller" ||
        unit?.custom_id !== "PETEASE-SANDBOX-ROLLER" ||
        item?.sku !== saved.sku || !Number.isInteger(quantity) ||
        quantity !== Number(saved.quantity) ||
        Number(item?.unit_amount?.value) !== 17.99 ||
        item?.unit_amount?.currency_code !== "USD" ||
        amount !== expected || amount !== Number(saved.amount) ||
        unit?.amount?.currency_code !== "USD" ||
        Number(capture?.amount?.value) !== expected ||
        capture?.amount?.currency_code !== "USD") {
      return res.status(422).json({ ok: false, error: "CAPTURE_ORDER_VALIDATION_FAILED" });
    }

    const shipping = fromPayPalShipping(unit);
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO petease_sandbox_order_events (order_id, provider_event_id, event_type, summary)
         VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (provider_event_id) DO NOTHING`,
        [saved.id, event.id, event.event_type, JSON.stringify({
          captureId,
          orderId,
          amount: expected.toFixed(2),
          currency: "USD",
          verified: true,
          addressStored: shipping.ok
        })]
      );
      if (shipping.ok) await storeOrderAddress(client, saved.id, shipping.address, cleanEmail(paypalOrder?.payer?.email_address));
      await client.query(
        `UPDATE petease_sandbox_orders
         SET payment_status = 'completed', paypal_capture_id = $2,
             captured_at = COALESCE(captured_at, NOW()), updated_at = NOW()
         WHERE id = $1 AND payment_status IN ('created', 'approved', 'completed')`,
        [saved.id, captureId]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    // Best effort: payment is already recorded. A failed CJ submission is stored for retry and
    // never turns a verified payment event into an error. Does nothing unless explicitly enabled.
    let cj = null;
    try { cj = await cjSubmit.maybeSubmit(orderId); } catch { cj = { status: "error" }; }
    return res.status(200).json({ ok: true, verified: true, sandbox: true,
      ...(cj && cj.status !== "disabled" ? { cj: cj.status } : {}) });
  } catch (error) {
    const code = error?.message === "DATABASE_URL_NOT_CONFIGURED" ? error.message :
      error?.message === "WEBHOOK_BODY_TOO_LARGE" ? error.message :
      error?.message === "WEBHOOK_RAW_BODY_UNAVAILABLE" ? error.message :
      "SANDBOX_WEBHOOK_PROCESSING_FAILED";
    return res.status(503).json({ ok: false, error: code });
  }
};

// Preserve the exact request bytes until signature verification is complete.
module.exports.config = { api: { bodyParser: false } };
