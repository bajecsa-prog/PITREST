const { Pool } = require("pg");

function getPool() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL_NOT_CONFIGURED");
  }
  if (!globalThis.__peteaseSandboxPool) {
    globalThis.__peteaseSandboxPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 2,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 5000,
      allowExitOnIdle: true
    });
  }
  return globalThis.__peteaseSandboxPool;
}

module.exports = {
  query: (text, values) => getPool().query(text, values),
  connect: () => getPool().connect()
};
