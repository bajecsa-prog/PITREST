// Static guards: nothing can create a supplier order or touch non-sandbox tables by accident.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const code = f => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const jsFiles = ["api", "lib"].flatMap(d => fs.readdirSync(path.join(root, d)).map(f => d + "/" + f)).filter(f => f.endsWith(".js"));

test("only lib/cj-client.js knows the CJ order-creation endpoint", () => {
  const users = jsFiles.filter(f => /createOrderV[0-9]|order\/createOrder|shopping\/order\/create/i.test(code(f)));
  assert.deepEqual(users, ["lib/cj-client.js"]);
});
test("only lib/cj-submit.js calls createOrder, and only after the live-mode check", () => {
  const callers = jsFiles.filter(f => /\.createOrder\(/.test(code(f)));
  assert.deepEqual(callers, ["lib/cj-submit.js"]);
  const src = read("lib/cj-submit.js");
  assert.ok(src.indexOf('if (mode !== "live")') !== -1 && src.indexOf('if (mode !== "live")') < src.indexOf(".createOrder("));
});
test("supplier submission is off unless explicitly enabled; live needs the adult approval value", () => {
  const { submissionMode } = require("../lib/cj-submit");
  const { ORDER_CREATION_APPROVAL } = require("../lib/cj-client");
  assert.equal(submissionMode({}), "off");
  assert.equal(submissionMode({ CJ_ORDER_SUBMISSION_ENABLED: "false", CJ_ORDER_CREATION_APPROVAL: ORDER_CREATION_APPROVAL }), "off");
  assert.equal(submissionMode({ CJ_ORDER_SUBMISSION_ENABLED: "true" }), "dry_run");
  assert.equal(submissionMode({ CJ_ORDER_SUBMISSION_ENABLED: "true", CJ_ORDER_CREATION_APPROVAL: "true" }), "dry_run");
  assert.equal(submissionMode({ CJ_ORDER_SUBMISSION_ENABLED: "true", CJ_ORDER_CREATION_APPROVAL: ORDER_CREATION_APPROVAL }), "live");
});
test("migration 002 only creates/alters petease_sandbox_* objects and never deletes or rewrites data", () => {
  const sql = read("db/migrations/002_cj_orders_and_buyer_email.sql").replace(/--.*$/gm, "");
  assert.doesNotMatch(sql, /(^|;)\s*(DROP|TRUNCATE|DELETE|UPDATE|INSERT|GRANT|REVOKE)\b/i);
  const tables = [...sql.matchAll(/(?:ALTER TABLE|CREATE TABLE IF NOT EXISTS|REFERENCES)\s+(?:IF NOT EXISTS\s+)?([a-z_\.]+)/gi)].map(m => m[1]);
  assert.ok(tables.length >= 3);
  for (const t of tables) assert.match(t, /^petease_sandbox_[a-z_]+$/);
  assert.match(sql, /^\s*BEGIN;/); assert.match(sql, /COMMIT;\s*$/);
  assert.match(sql, /'pending', 'dry_run', 'submitted', 'failed', 'blocked'/);
});
test("schema.sql stays in sync with migration 002 (same CJ table definition)", () => {
  const norm = t => t.replace(/--.*$/gm, "").replace(/\s+/g, " ");
  const table = t => norm(t).match(/CREATE TABLE IF NOT EXISTS petease_sandbox_cj_orders \(.*?\);/)[0];
  assert.equal(table(read("db/schema.sql")), table(read("db/migrations/002_cj_orders_and_buyer_email.sql")));
});
