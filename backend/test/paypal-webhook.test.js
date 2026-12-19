const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/paypal-webhook");
const db = require("../lib/db");

function responseRecorder() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

function request(body, headers = {}, method = "POST") {
  return {
    method,
    headers,
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
    }
  };
}

const originalFetch = global.fetch;
const originalQuery = db.query;
const originalConnect = db.connect;
const envKeys = [
  "PAYPAL_SANDBOX_ENABLED",
  "PAYPAL_SANDBOX_WEBHOOK_ID",
  "PAYPAL_SANDBOX_CLIENT_ID",
  "PAYPAL_SANDBOX_CLIENT_SECRET"
];
const originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));

function configureSandbox() {
  process.env.PAYPAL_SANDBOX_ENABLED = "true";
  process.env.PAYPAL_SANDBOX_WEBHOOK_ID = "test-webhook-id";
  process.env.PAYPAL_SANDBOX_CLIENT_ID = "test-client-id";
  process.env.PAYPAL_SANDBOX_CLIENT_SECRET = "test-client-secret";
}

const validHeaders = {
  "paypal-auth-algo": "SHA256withRSA",
  "paypal-cert-url": "https://api-m.sandbox.paypal.com/cert",
  "paypal-transmission-id": "transmission-test",
  "paypal-transmission-sig": "signature-test",
  "paypal-transmission-time": "2026-12-16T12:00:00Z"
};

test.afterEach(() => {
  global.fetch = originalFetch;
  db.query = originalQuery;
  db.connect = originalConnect;
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

test("rejects non-POST methods", async () => {
  const res = responseRecorder();
  await handler(request({}, {}, "GET"), res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, "POST");
});

test("fails closed when sandbox webhook configuration is missing", async () => {
  for (const key of envKeys) delete process.env[key];
  const res = responseRecorder();
  await handler(request({ id: "evt_1", event_type: "PAYMENT.CAPTURE.COMPLETED" }), res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.error, "SANDBOX_WEBHOOK_NOT_CONFIGURED");
});

test("rejects malformed JSON", async () => {
  configureSandbox();
  const res = responseRecorder();
  await handler(request("{not-json}", validHeaders), res);
  assert.equal(res.statusCode, 400);
});

test("rejects webhook requests missing PayPal signature headers", async () => {
  configureSandbox();
  const res = responseRecorder();
  await handler(request({ id: "evt_1", event_type: "PAYMENT.CAPTURE.COMPLETED" }), res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, "WEBHOOK_HEADERS_MISSING");
});

test("rejects a webhook when PayPal signature verification fails", async () => {
  configureSandbox();
  let verificationCalls = 0;
  global.fetch = async url => {
    if (String(url).endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "test-token", expires_in: 300 }) };
    }
    verificationCalls++;
    return { ok: true, json: async () => ({ verification_status: "FAILURE" }) };
  };

  const res = responseRecorder();
  await handler(request({ id: "evt_2", event_type: "PAYMENT.CAPTURE.COMPLETED" }, validHeaders), res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error, "WEBHOOK_SIGNATURE_INVALID");
  assert.equal(verificationCalls, 1);
});

test("preserves the exact original event JSON in PayPal signature verification", async () => {
  configureSandbox();
  const originalEvent = '{ "event_type" : "CHECKOUT.ORDER.APPROVED", "id" : "evt_3" }';
  let verificationBody = "";
  global.fetch = async (url, options = {}) => {
    if (String(url).endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "test-token", expires_in: 300 }) };
    }
    verificationBody = options.body;
    return { ok: true, json: async () => ({ verification_status: "SUCCESS" }) };
  };

  const res = responseRecorder();
  await handler(request(originalEvent, validHeaders), res);
  assert.equal(res.statusCode, 200);
  assert.ok(verificationBody.includes('"webhook_event":' + originalEvent));
});

test("acknowledges verified non-capture events without touching the order database", async () => {
  configureSandbox();
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push(String(url));
    if (String(url).endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "test-token", expires_in: 300 }) };
    }
    return { ok: true, json: async () => ({ verification_status: "SUCCESS" }) };
  };
  let dbCalled = false;
  db.query = async () => { dbCalled = true; throw new Error("unexpected"); };

  const res = responseRecorder();
  await handler(request({ id: "evt_4", event_type: "CHECKOUT.ORDER.APPROVED" }, validHeaders), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.ignored, true);
  assert.ok(calls.some(url => url.endsWith("/v1/notifications/verify-webhook-signature")));
  assert.equal(dbCalled, false);
  assert.equal(res.headers["Cache-Control"], "no-store");
});

test("records a verified full Sandbox refund and reconciles the order status", async () => {
  configureSandbox();
  const event = {
    id: "evt_refund_full",
    event_type: "PAYMENT.CAPTURE.REFUNDED",
    resource: {
      id: "REFUND12345",
      status: "COMPLETED",
      amount: { currency_code: "USD", value: "35.98" },
      links: [{
        rel: "up",
        href: "https://api.sandbox.paypal.com/v2/payments/captures/CAPTURE12345",
        method: "GET"
      }]
    }
  };
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "test-token", expires_in: 300 }) };
    }
    if (String(url).endsWith("/verify-webhook-signature")) {
      return { ok: true, json: async () => ({ verification_status: "SUCCESS" }) };
    }
    if (String(url).endsWith("/v2/payments/refunds/REFUND12345")) {
      return {
        ok: true,
        json: async () => ({
          id: "REFUND12345",
          status: "COMPLETED",
          amount: { currency_code: "USD", value: "35.98" },
          seller_payable_breakdown: {
            total_refunded_amount: { currency_code: "USD", value: "35.98" }
          },
          links: [{
            rel: "up",
            href: "https://api-m.sandbox.paypal.com/v2/payments/captures/CAPTURE12345"
          }]
        })
      };
    }
    throw new Error("unexpected PayPal URL");
  };

  db.query = async (sql, values) => {
    assert.match(sql, /WHERE paypal_capture_id = \$1/);
    assert.deepEqual(values, ["CAPTURE12345"]);
    return {
      rows: [{
        id: 12, sku: "CJMY200580801AZ", quantity: 2, currency: "USD",
        amount: "35.98", payment_status: "completed"
      }]
    };
  };
  const statements = [];
  db.connect = async () => ({
    async query(sql, values) { statements.push({ sql, values }); return { rows: [] }; },
    release() {}
  });

  const res = responseRecorder();
  await handler(request(event, validHeaders), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.refunded, true);
  assert.ok(calls.some(call => call.url.endsWith("/v2/payments/refunds/REFUND12345")));
  assert.ok(statements.some(item => item.sql.includes("SET payment_status = 'refunded'")));
  assert.ok(statements.some(item => item.sql.includes("INSERT INTO petease_sandbox_order_events")));
  assert.equal(statements.at(-1).sql, "COMMIT");
});

test("records partial refund notification without marking the order fully refunded", async () => {
  configureSandbox();
  const event = {
    id: "evt_refund_partial",
    event_type: "PAYMENT.CAPTURE.REFUNDED",
    resource: {
      id: "REFUNDPARTIAL1",
      status: "COMPLETED",
      amount: { currency_code: "USD", value: "10.00" },
      links: [{
        rel: "up",
        href: "https://api.sandbox.paypal.com/v2/payments/captures/CAPTURE12345"
      }]
    }
  };
  global.fetch = async url => {
    if (String(url).endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "test-token", expires_in: 300 }) };
    }
    if (String(url).endsWith("/verify-webhook-signature")) {
      return { ok: true, json: async () => ({ verification_status: "SUCCESS" }) };
    }
    return {
      ok: true,
      json: async () => ({
        id: "REFUNDPARTIAL1",
        status: "COMPLETED",
        amount: { currency_code: "USD", value: "10.00" },
        seller_payable_breakdown: {
          total_refunded_amount: { currency_code: "USD", value: "10.00" }
        },
        links: [{ rel: "up", href: "https://api.sandbox.paypal.com/v2/payments/captures/CAPTURE12345" }]
      })
    };
  };
  db.query = async () => ({
    rows: [{
      id: 13, sku: "CJMY200580801AZ", quantity: 2, currency: "USD",
      amount: "35.98", payment_status: "completed"
    }]
  });
  const statements = [];
  db.connect = async () => ({
    async query(sql, values) { statements.push({ sql, values }); return { rows: [] }; },
    release() {}
  });

  const res = responseRecorder();
  await handler(request(event, validHeaders), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.partialRefund, true);
  assert.equal(statements.some(item => item.sql.includes("SET payment_status = 'refunded'")), false);
  assert.ok(statements.some(item => item.values?.[2] === event.event_type));
  assert.equal(statements.at(-1).sql, "COMMIT");
});


test("reconciles a completed capture with strict order identity checks and preserves refunded states", async () => {
  configureSandbox();
  const event = {
    id: "evt_capture_completed",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: {
      id: "CAPTURE98765",
      status: "COMPLETED",
      supplementary_data: { related_ids: { order_id: "5O190127TN364715T" } }
    }
  };
  global.fetch = async (url) => {
    const target = String(url);
    if (target.endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "test-token", expires_in: 300 }) };
    }
    if (target.endsWith("/verify-webhook-signature")) {
      return { ok: true, json: async () => ({ verification_status: "SUCCESS" }) };
    }
    if (target.endsWith("/v2/checkout/orders/5O190127TN364715T")) {
      return {
        ok: true,
        json: async () => ({
          id: "5O190127TN364715T",
          status: "COMPLETED",
          intent: "CAPTURE",
          purchase_units: [{
            reference_id: "petease-roller",
            custom_id: "PETEASE-SANDBOX-ROLLER",
            amount: { currency_code: "USD", value: "35.98" },
            items: [{
              sku: "CJMY200580801AZ",
              quantity: "2",
              unit_amount: { currency_code: "USD", value: "17.99" }
            }],
            payments: {
              captures: [{
                id: "CAPTURE98765",
                status: "COMPLETED",
                amount: { currency_code: "USD", value: "35.98" }
              }]
            }
          }]
        })
      };
    }
    throw new Error("unexpected PayPal URL");
  };
  db.query = async (sql, values) => {
    assert.match(sql, /WHERE paypal_order_id = \$1/);
    assert.deepEqual(values, ["5O190127TN364715T"]);
    return {
      rows: [{
        id: 21, sku: "CJMY200580801AZ", quantity: 2, currency: "USD",
        amount: "35.98"
      }]
    };
  };
  const statements = [];
  db.connect = async () => ({
    async query(sql, values) { statements.push({ sql, values }); return { rows: [] }; },
    release() {}
  });

  const res = responseRecorder();
  await handler(request(event, validHeaders), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.verified, true);
  assert.equal(res.body.sandbox, true);
  const update = statements.find(item => item.sql.includes("UPDATE petease_sandbox_orders"));
  assert.ok(update);
  assert.match(update.sql, /payment_status IN \('created', 'approved', 'completed'\)/);
  assert.doesNotMatch(update.sql, /payment_status <> 'completed'/);
  assert.equal(statements.at(-1).sql, "COMMIT");
});

test("rejects a verified capture whose PayPal order reference does not match PetEase", async () => {
  configureSandbox();
  const event = {
    id: "evt_capture_wrong_reference",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: {
      id: "CAPTURE98766",
      status: "COMPLETED",
      supplementary_data: { related_ids: { order_id: "5O190127TN364715T" } }
    }
  };
  global.fetch = async (url) => {
    const target = String(url);
    if (target.endsWith("/v1/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "test-token", expires_in: 300 }) };
    }
    if (target.endsWith("/verify-webhook-signature")) {
      return { ok: true, json: async () => ({ verification_status: "SUCCESS" }) };
    }
    return {
      ok: true,
      json: async () => ({
        status: "COMPLETED",
        intent: "CAPTURE",
        purchase_units: [{
          reference_id: "another-product",
          custom_id: "PETEASE-SANDBOX-ROLLER",
          amount: { currency_code: "USD", value: "17.99" },
          items: [{
            sku: "CJMY200580801AZ",
            quantity: "1",
            unit_amount: { currency_code: "USD", value: "17.99" }
          }],
          payments: {
            captures: [{
              id: "CAPTURE98766",
              status: "COMPLETED",
              amount: { currency_code: "USD", value: "17.99" }
            }]
          }
        }]
      })
    };
  };
  db.query = async () => ({
    rows: [{
      id: 22, sku: "CJMY200580801AZ", quantity: 1, currency: "USD",
      amount: "17.99"
    }]
  });
  let connected = false;
  db.connect = async () => { connected = true; throw new Error("unexpected database write"); };

  const res = responseRecorder();
  await handler(request(event, validHeaders), res);
  assert.equal(res.statusCode, 422);
  assert.equal(res.body.error, "CAPTURE_ORDER_VALIDATION_FAILED");
  assert.equal(connected, false);
});
