const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/cj-product");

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

test("allows the dedicated Preview storefront to read the read-only CJ product endpoint", async () => {
  const previous = process.env.CJ_API_KEY;
  delete process.env.CJ_API_KEY;
  try {
    const res = responseRecorder();
    await handler({ method: "GET", headers: { origin: previewOrigin } }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers["Access-Control-Allow-Origin"], previewOrigin);
    assert.equal(res.body.code, "CJ_API_KEY_MISSING");
  } finally {
    if (previous === undefined) delete process.env.CJ_API_KEY;
    else process.env.CJ_API_KEY = previous;
  }
});

test("continues allowing the public storefront to read CJ stock", async () => {
  const previous = process.env.CJ_API_KEY;
  delete process.env.CJ_API_KEY;
  try {
    const res = responseRecorder();
    await handler({ method: "GET", headers: { origin: githubPagesOrigin } }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers["Access-Control-Allow-Origin"], githubPagesOrigin);
  } finally {
    if (previous === undefined) delete process.env.CJ_API_KEY;
    else process.env.CJ_API_KEY = previous;
  }
});

test("does not grant CJ API CORS access to unknown origins", async () => {
  const previous = process.env.CJ_API_KEY;
  delete process.env.CJ_API_KEY;
  try {
    const res = responseRecorder();
    await handler({ method: "GET", headers: { origin: "https://example.com" } }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers["Access-Control-Allow-Origin"], undefined);
  } finally {
    if (previous === undefined) delete process.env.CJ_API_KEY;
    else process.env.CJ_API_KEY = previous;
  }
});

test("handles Preview preflight without exposing supplier credentials", async () => {
  const res = responseRecorder();
  await handler({ method: "OPTIONS", headers: { origin: previewOrigin } }, res);
  assert.equal(res.statusCode, 204);
  assert.equal(res.ended, true);
  assert.equal(res.headers["Access-Control-Allow-Origin"], previewOrigin);
  assert.equal(res.headers["Access-Control-Allow-Methods"], "GET, OPTIONS");
});
