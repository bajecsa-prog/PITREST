const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL_NOT_CONFIGURED");
}

const pool = globalThis.__peteaseSandboxPool || new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 2,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 5000,
  allowExitOnIdle: true
});

globalThis.__peteaseSandboxPool = pool;

module.exports = {
  query: (text, values) => pool.query(text, values),
  connect: () => pool.connect()
};
