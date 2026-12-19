const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/paypal-config");

function responseRecorder() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; }
  };
}

const previewOrigin = "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app";
const envKeys = ["PAYPAL_SANDBOX_ENABLED", "PAYPAL_SANDBOX_CLIENT_ID", "PAYPAL_SANDBOX_CLIENT_SECRET"];
const originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));

test.afterEach(() => {
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

test("serves sandbox config only to the dedicated preview origin", () => {
  process.env.PAYPAL_SANDBOX_ENABLED = "true";
  process.env.PAYPAL_SANDBOX_CLIENT_ID = "sandbox-public-client-id";
  process.env.PAYPAL_SANDBOX_CLIENT_SECRET = "sandbox-secret";
  const req = { method: "GET", headers: { origin: previewOrigin } };
  const res = responseRecorder();
  handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.enabled, true);
  assert.equal(res.body.environment, "sandbox");
  assert.equal(res.body.clientId, "sandbox-public-client-id");
  assert.equal(res.headers["Access-Control-Allow-Origin"], previewOrigin);
  assert.equal(res.headers["Cache-Control"], "no-store");
});

test("blocks the public GitHub Pages storefront from reading sandbox config", () => {
  const req = { method: "GET", headers: { origin: "https://bajecsa-prog.github.io" } };
  const res = responseRecorder();
  handler(req, res);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.error, "Origin not allowed");
  assert.equal(res.headers["Access-Control-Allow-Origin"], undefined);
});

test("handles preflight requests only for the dedicated preview origin", () => {
  const req = { method: "OPTIONS", headers: { origin: previewOrigin } };
  const res = responseRecorder();
  handler(req, res);
  assert.equal(res.statusCode, 204);
  assert.equal(res.headers["Access-Control-Allow-Methods"], "GET, OPTIONS");
});

test("reports sandbox as disabled when credentials are incomplete", () => {
  process.env.PAYPAL_SANDBOX_ENABLED = "true";
  process.env.PAYPAL_SANDBOX_CLIENT_ID = "sandbox-public-client-id";
  delete process.env.PAYPAL_SANDBOX_CLIENT_SECRET;
  const req = { method: "GET", headers: { origin: previewOrigin } };
  const res = responseRecorder();
  handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.enabled, false);
  assert.equal(res.body.clientId, null);
});
