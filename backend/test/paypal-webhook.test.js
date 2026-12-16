const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/paypal-webhook");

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

  const res = responseRecorder();
  await handler(request({ id: "evt_3", event_type: "CHECKOUT.ORDER.APPROVED" }, validHeaders), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.ignored, true);
  assert.ok(calls.some(url => url.endsWith("/v1/notifications/verify-webhook-signature")));
  assert.equal(res.headers["Cache-Control"], "no-store");
});
