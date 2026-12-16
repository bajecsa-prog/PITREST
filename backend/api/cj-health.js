module.exports = async function handler(req, res) {
  const allowedOrigin = "https://bajecsa-prog.github.io";
  const origin = req.headers.origin;

  if (origin === allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const apiKey = process.env.CJ_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      ok: false,
      authenticated: false,
      code: "CJ_API_KEY_MISSING"
    });
  }

  try {
    const response = await fetch(
      "https://developers.cjdropshipping.com/api2.0/v1/authentication/getAccessToken",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey }),\n        signal: AbortSignal.timeout(10000)
      }
    );

    const result = await response.json().catch(() => null);
    const authenticated =
      response.ok &&
      result &&
      (result.code === 200 || result.code === 0) &&
      result.success !== false &&
      result.result !== false &&
      typeof result.data?.accessToken === "string" &&
      result.data.accessToken.length > 0;

    if (!authenticated) {
      return res.status(502).json({
        ok: false,
        authenticated: false,
        code: Number.isInteger(result?.code) ? result.code : "CJ_AUTH_FAILED"
      });
    }

    // Never return or log CJ access/refresh tokens.
    return res.status(200).json({
      ok: true,
      authenticated: true,
      service: "cjdropshipping"
    });
  } catch {
    return res.status(502).json({
      ok: false,
      authenticated: false,
      code: "CJ_CONNECTION_FAILED"
    });
  }
};
