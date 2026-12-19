// Stores a validated shipping address once per order. Idempotent.
async function storeOrderAddress(client, orderId, a, email) {
  await client.query(
    `INSERT INTO petease_sandbox_order_addresses
      (order_id, full_name, line1, line2, city, state, postal_code, country_code, buyer_email)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (order_id) DO NOTHING`,
    [orderId, a.fullName, a.line1, a.line2 || null, a.city, a.state, a.postalCode, a.countryCode, email || null]
  );
}
module.exports = { storeOrderAddress };
