// Minimal CJ API 2.0 client. Uses the server-side API key only; never logs it or customer data.
const BASE = "https://developers.cjdropshipping.com/api2.0/v1";
// Creating a CJ order (even with isSandbox=1) can create a real supplier order. The client refuses
// to do it unless an adult sets this exact value in the server environment.
const ORDER_CREATION_APPROVAL = "APPROVED_BY_ADULT_SANDBOX_SUPPLIER_ORDERS";
const parse = res => res.json().catch(() => null);

function createCjClient(apiKey) {
  let token = null;
  async function accessToken() {
    if (token) return token;
    const res = await fetch(BASE + "/authentication/getAccessToken", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey }), signal: AbortSignal.timeout(10000)
    });
    const d = await parse(res);
    const t = d && d.data && d.data.accessToken;
    if (!res.ok || !d || d.code !== 200 || d.result === false || typeof t !== "string" || !t) throw new Error("CJ_AUTH_FAILED");
    token = t;
    return t;
  }
  async function request(path, { method = "GET", query, body, timeout = 15000 } = {}) {
    const t = await accessToken();
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, String(v));
    const res = await fetch(url, {
      method,
      headers: Object.assign({ "CJ-Access-Token": t }, body ? { "Content-Type": "application/json" } : {}),
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout)
    });
    return { httpOk: res.ok, data: await parse(res) };
  }
  return {
    // Returns { CN: n, US: n, ... } total inventory per origin for one variant.
    async getVariantStock(pid, vid) {
      const { httpOk, data } = await request("/product/stock/getInventoryByPid", { query: { pid } });
      const list = data && data.data && data.data.variantInventories;
      if (!httpOk || !data || data.code !== 200 || !Array.isArray(list)) throw new Error("CJ_INVENTORY_UNAVAILABLE");
      const entry = list.find(v => String(v.vid) === String(vid));
      const out = {};
      for (const i of (entry && entry.inventory) || []) {
        out[i.countryCode] = Number(i.totalInventory) || ((Number(i.cjInventory) || 0) + (Number(i.factoryInventory) || 0));
      }
      return out;
    },
    // CJ treats a repeated orderNumber as the same order, so retrying after a timeout is safe.
    async createOrder(payload) {
      if (process.env.CJ_ORDER_CREATION_APPROVAL !== ORDER_CREATION_APPROVAL || !payload || payload.isSandbox !== 1) {
        throw new Error("CJ_ORDER_CREATION_NOT_APPROVED");
      }
      const { httpOk, data } = await request("/shopping/order/createOrderV2", { method: "POST", body: payload, timeout: 25000 });
      const orderId = data && data.data && data.data.orderId;
      if (httpOk && data && data.code === 200 && data.result !== false && orderId) return { ok: true, orderId: String(orderId) };
      return { ok: false, code: data && Number.isInteger(data.code) ? String(data.code) : "ORDER_REJECTED" };
    },
    async getOrder(orderId) {
      const { httpOk, data } = await request("/shopping/order/getOrderDetail", { query: { orderId } });
      if (!httpOk || !data || data.code !== 200 || data.result === false || !data.data) throw new Error("CJ_ORDER_LOOKUP_FAILED");
      return data.data;
    }
  };
}
module.exports = { createCjClient, ORDER_CREATION_APPROVAL };
