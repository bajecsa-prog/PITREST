// Automatic CJ order submission after a verified PayPal capture.
// Safety: OFF unless CJ_ORDER_SUBMISSION_ENABLED=true. Sandbox payload only (isSandbox=1).
// Idempotent: one row per order (UNIQUE order_id), one CJ orderNumber per order, bounded retries.
const db = require("./db");
const product = require("./product");
const { createCjClient, ORDER_CREATION_APPROVAL } = require("./cj-client");
const { buildCjOrderPayload } = require("./cj-fulfillment");
const MAX_ATTEMPTS = 3;

// off      : nothing happens (default)
// dry_run  : validates everything and records what WOULD be sent; never calls CJ order creation
// live     : only with the explicit adult approval value; payload is still always isSandbox=1
function submissionMode(env) {
  if (env.CJ_ORDER_SUBMISSION_ENABLED !== "true") return "off";
  return env.CJ_ORDER_CREATION_APPROVAL === ORDER_CREATION_APPROVAL ? "live" : "dry_run";
}
const safeCode = (error, fallback) => (error && /^CJ_[A-Z_]{3,40}$/.test(String(error.message))) ? error.message : fallback;

async function recordEvent(orderRowId, id, type, summary) {
  await db.query(
    `INSERT INTO petease_sandbox_order_events (order_id, provider_event_id, event_type, summary)
     VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT (provider_event_id) DO NOTHING`,
    [orderRowId, id, type, JSON.stringify(summary)]
  );
}
async function finish(order, status, code, attempts) {
  await db.query(
    `UPDATE petease_sandbox_cj_orders SET status=$2, last_error_code=$3, updated_at=NOW() WHERE order_id=$1`,
    [order.id, status, code]
  );
  await recordEvent(order.id, "cj-" + status + "-" + order.id + "-" + attempts, "sandbox.cj." + status, { status, attempts, code });
  return { status, code };
}

async function submit(paypalOrderId, { manual, cj, mode }) {
  const loaded = await db.query(
    `SELECT o.id, o.sku, o.quantity, o.payment_status, o.paypal_capture_id,
            a.full_name, a.line1, a.line2, a.city, a.state, a.postal_code, a.country_code
     FROM petease_sandbox_orders o
     LEFT JOIN petease_sandbox_order_addresses a ON a.order_id = o.id
     WHERE o.paypal_order_id = $1`, [paypalOrderId]);
  const row = loaded.rows[0];
  if (!row) return { status: "order_not_found" };
  const orderNumber = "PETEASE-" + row.id;

  let claimed = await db.query(
    `INSERT INTO petease_sandbox_cj_orders (order_id, cj_order_number, status, attempts)
     VALUES ($1, $2, 'pending', 1) ON CONFLICT (order_id) DO NOTHING RETURNING id, attempts`,
    [row.id, orderNumber]);
  if (!claimed.rows[0]) {
    claimed = await db.query(
      `UPDATE petease_sandbox_cj_orders SET status='pending', attempts=attempts+1, updated_at=NOW()
       WHERE order_id=$1
         AND (status IN ('failed','blocked') OR ($3::boolean AND status='dry_run')
              OR (status='pending' AND updated_at < NOW() - INTERVAL '10 minutes'))
         AND (attempts < $2 OR $3::boolean)
       RETURNING id, attempts`, [row.id, MAX_ATTEMPTS, !!manual]);
  }
  if (!claimed.rows[0]) {
    const existing = await db.query(
      `SELECT status, cj_order_id, attempts FROM petease_sandbox_cj_orders WHERE order_id=$1`, [row.id]);
    return { status: (existing.rows[0] || {}).status || "unknown", duplicate: true };
  }
  const attempts = claimed.rows[0].attempts;
  const order = { id: row.id, sku: row.sku, quantity: row.quantity, payment_status: row.payment_status, paypal_capture_id: row.paypal_capture_id };
  const address = row.full_name ? { fullName: row.full_name, line1: row.line1, line2: row.line2 || "", city: row.city,
    state: row.state, postalCode: row.postal_code, countryCode: row.country_code } : null;
  const env = process.env;
  const origin = env.CJ_ORIGIN || "CN";
  const logisticName = env.CJ_LOGISTIC_NAME;

  let stock = {};
  try { stock = await cj.getVariantStock(product.cjProductId, product.cjVariantId); }
  catch (error) { return finish(order, "failed", safeCode(error, "CJ_INVENTORY_UNAVAILABLE"), attempts); }

  const built = buildCjOrderPayload({ order, address, variant: { vid: product.cjVariantId, stock: stock[origin] },
    logisticName, origin, factoryFulfillmentConfirmed: mode === "dry_run" || env.CJ_FACTORY_FULFILLMENT_CONFIRMED === "true" });
  if (!built.ok) return finish(order, "blocked", built.blockers.join(","), attempts);

  if (mode !== "live") {
    const warnings = origin === "CN" && env.CJ_FACTORY_FULFILLMENT_CONFIRMED !== "true" ? ["factory_fulfillment_unconfirmed"] : [];
    await db.query(
      `UPDATE petease_sandbox_cj_orders SET status='dry_run', logistic_name=$2, last_error_code=NULL, updated_at=NOW() WHERE order_id=$1`,
      [order.id, logisticName]);
    await recordEvent(order.id, "cj-dry_run-" + order.id + "-" + attempts, "sandbox.cj.dry_run",
      { status: "dry_run", attempts, logisticName, origin, productLines: built.payload.products.length, warnings });
    return { status: "dry_run", warnings };
  }

  let result;
  try { result = await cj.createOrder(built.payload); }
  catch (error) { return finish(order, "failed", "CJ_REQUEST_FAILED", attempts); }
  if (!result.ok) return finish(order, "failed", "CJ_" + result.code, attempts);

  await db.query(
    `UPDATE petease_sandbox_cj_orders SET status='submitted', cj_order_id=$2, logistic_name=$3,
       submitted_at=NOW(), last_error_code=NULL, updated_at=NOW() WHERE order_id=$1`,
    [order.id, result.orderId, logisticName]);
  await recordEvent(order.id, "cj-submitted-" + order.id, "sandbox.cj.submitted",
    { status: "submitted", attempts, cjOrderId: result.orderId, logisticName });
  return { status: "submitted", cjOrderId: result.orderId };
}

async function maybeSubmit(paypalOrderId, opts = {}) {
  const env = process.env;
  const mode = submissionMode(env);
  if (mode === "off") return { status: "disabled" };
  if (!env.CJ_API_KEY && !opts.cj) return { status: "not_configured" };
  return submit(paypalOrderId, { manual: !!opts.manual, mode, cj: opts.cj || createCjClient(env.CJ_API_KEY) });
}

// Copies CJ status and tracking onto the stored order. Read-only toward CJ.
async function syncTracking(paypalOrderId, opts = {}) {
  if (!process.env.CJ_API_KEY) return { status: "not_configured" };
  const found = await db.query(
    `SELECT o.id, c.cj_order_id FROM petease_sandbox_orders o
     JOIN petease_sandbox_cj_orders c ON c.order_id = o.id WHERE o.paypal_order_id = $1`, [paypalOrderId]);
  const row = found.rows[0];
  if (!row || !row.cj_order_id) return { status: "no_cj_order" };
  const cj = opts.cj || createCjClient(process.env.CJ_API_KEY);
  const detail = await cj.getOrder(row.cj_order_id);
  const url = typeof detail.trackingUrl === "string" && /^https:\/\//i.test(detail.trackingUrl) ? detail.trackingUrl : null;
  await db.query(
    `UPDATE petease_sandbox_cj_orders SET cj_status=$2, tracking_number=$3, tracking_url=$4, updated_at=NOW() WHERE order_id=$1`,
    [row.id, detail.orderStatus || null, detail.trackNumber || null, url]);
  return { status: "synced", cjStatus: detail.orderStatus || null, hasTracking: !!detail.trackNumber };
}

module.exports = { maybeSubmit, syncTracking, submissionMode, MAX_ATTEMPTS };
