const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/health");

const previewOrigin = "https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app";
const githubPagesOrigin = "https://bajecsa-prog.github.io";

function responseRecorder() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    ended: false,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { this.ended = true; return this; }
  };
}

test("allows the dedicated Preview storefront to read health status", () => {
  const req = { method: "GET", headers: { origin: previewOrigin } };
  const res = responseRecorder();
  handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Access-Control-Allow-Origin"], previewOrigin);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.checkout, "disabled");
});

test("continues allowing the public GitHub Pages storefront to read health status", () => {
  const req = { method: "GET", headers: { origin: githubPagesOrigin } };
  const res = responseRecorder();
  handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Access-Control-Allow-Origin"], githubPagesOrigin);
});

test("does not reflect an unapproved origin", () => {
  const req = { method: "GET", headers: { origin: "https://example.com" } };
  const res = responseRecorder();
  handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Access-Control-Allow-Origin"], undefined);
});

test("handles Preview preflight requests", () => {
  const req = { method: "OPTIONS", headers: { origin: previewOrigin } };
  const res = responseRecorder();
  handler(req, res);
  assert.equal(res.statusCode, 204);
  assert.equal(res.ended, true);
  assert.equal(res.headers["Access-Control-Allow-Origin"], previewOrigin);
  assert.equal(res.headers["Access-Control-Allow-Methods"], "GET, OPTIONS");
});

test("rejects unsupported methods", () => {
  const req = { method: "POST", headers: { origin: previewOrigin } };
  const res = responseRecorder();
  handler(req, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers["Allow"], "GET, OPTIONS");
});
