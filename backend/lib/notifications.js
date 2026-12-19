// Prepares sanitized notification messages. Does NOT send anything: no provider is configured.
// Never includes address, payment data or secrets.
function buildOrderNotification(order, kind) {
  const ref = "PETEASE-" + Number(order && order.id);
  if (!order || !Number.isInteger(Number(order.id))) throw new Error("ORDER_REQUIRED");
  const qty = Number(order.quantity);
  const amount = Number(order.amount).toFixed(2);
  const kinds = {
    owner_paid: { to: "owner", subject: "[Sandbox] New paid order " + ref,
      text: "Sandbox order " + ref + ": " + qty + " x PetEase roller, USD " + amount + ". Fulfillment is dry-run only." },
    customer_received: { to: "customer", subject: "We received your order " + ref,
      text: "Thanks! Order " + ref + " (" + qty + " item(s), USD " + amount + ") is received. We will email tracking once it ships." },
    owner_blocked: { to: "owner", subject: "[Sandbox] Order " + ref + " cannot be fulfilled",
      text: "Order " + ref + " is paid but blocked: " + (order.blockers || []).join(", ") + "." }
  };
  if (!kinds[kind]) throw new Error("UNKNOWN_NOTIFICATION_KIND");
  return { ...kinds[kind], sandbox: true };
}
module.exports = { buildOrderNotification };
