# PetEase API

Separate serverless API project for the PetEase storefront.

## Endpoints

- `GET /api/health` — basic service status only; it does not indicate checkout readiness.
- `GET /api/cj-health` — authenticates with CJ using the server-side API key and returns a sanitized status.
- `GET /api/cj-product` — read-only lookup of PetEase by CJ product ID; fetches variants, inventory data and an example US shipping quote. It never creates an order or returns access tokens.
- `GET /api/paypal-config` — exposes the sandbox client ID only when sandbox mode is explicitly enabled.
- `POST /api/paypal-create-order` and `POST /api/paypal-capture-order` — PayPal Sandbox test flow, fixed to the PetEase item and USD 17.99 each.
- `POST /api/orders` — deliberately returns HTTP 503. Checkout and supplier fulfillment are not open.

## Current product and pricing reference

- Storefront display price: USD 17.99 (planned; not a validated final price).
- Example supplier cost for one White / Orange unit shipped by CJPacket Ordinary to New York, NY 10001: USD 8.66 (USD 1.39 product + USD 7.27 shipping).
- The USD 9.33 difference is gross margin before payment fees, taxes, refunds, advertising, customer support and other expenses. It is not net profit.
- CJ stock, prices and shipping quotes can change. Factory inventory is not the same as CJ warehouse inventory.

## Order database preparation

A PostgreSQL schema draft is provided at `db/schema.sql`. It is intentionally sandbox-only and stores payment/order identifiers and status data, not customer addresses or payment credentials.

The schema is not a connected database. Before wiring it into API handlers:
1. An authorized adult must choose and create a database provider/project.
2. Store its connection string as an encrypted Vercel environment variable named `DATABASE_URL`; never put it in GitHub or chat.
3. Choose a supported PostgreSQL driver and test connection pooling in the deployed serverless runtime.
4. Add verified PayPal webhook handling and idempotent persistence before treating a payment as an order.
5. Keep the existing production checkout guard in place.

## Current commercial readiness

- Storefront is a preview.
- CJ integration is read-only.
- PayPal integration is Sandbox only.
- No durable order database is connected.
- No verified PayPal webhook handler is implemented.
- No CJ order creation or automatic fulfillment is implemented.
- No live payment or customer order is accepted.

## Before accepting any real orders

1. Confirm exact product specifications, variant, current CJ warehouse inventory and destination-specific shipping.
2. Confirm commercial-use permission for supplier images and videos.
3. Set a final retail price based on landed cost, fees, taxes, refunds and support costs.
4. Complete adult-managed business, payment-provider and legal/compliance setup.
5. Implement durable order storage, verified payment webhooks, idempotency and refunds.
6. Implement secure CJ order submission and supplier status/tracking updates.
7. Collect only necessary customer information and protect it appropriately.
8. Publish accurate contact, shipping, returns, privacy and terms information.
9. Complete end-to-end sandbox tests before any separate adult-led production review.

Never commit supplier or payment secrets. Store them only as encrypted Vercel environment variables managed by an authorized adult. Never enable live payments as part of this development branch.
