# PetEase API

Separate serverless API project for the PetEase storefront.

## Endpoints

- `GET /api/health` — basic service status only; it does not indicate checkout readiness.
- `GET /api/cj-health` — authenticates with CJ using the server-side API key and returns a sanitized status.
- `GET /api/cj-product` — read-only lookup of PetEase by CJ product ID; fetches variants, inventory data and an example US shipping quote. It never creates an order or returns access tokens.
- `GET /api/cj-order-status?orderId=...` — protected, read-only CJ order lookup. Requires `Authorization: Bearer <PETEASE_ADMIN_TOKEN>`; returns only order status and tracking fields, not recipient details. Fails closed until the admin token and CJ API key are configured.
- `GET /api/paypal-config` — exposes the sandbox client ID only when sandbox mode is explicitly enabled and the request comes from the dedicated Preview storefront origin.
- `POST /api/paypal-create-order` — creates a PayPal Sandbox order and records it in Neon before returning the order ID.
- `POST /api/paypal-capture-order` — validates and captures a Sandbox order, then records its capture status in Neon.
- `POST /api/paypal-webhook` — verifies PayPal Sandbox webhook signatures through PayPal's verification API, validates completed captures against the stored order and fixed SKU/price, and records verified events idempotently.
- `POST /api/orders` — deliberately returns HTTP 503. General checkout and supplier fulfillment are not open.

## Sandbox database

- Neon project: `petease`.
- Isolated branch: `petease-sandbox`.
- Database: `neondb`.
- Tables: `petease_sandbox_orders` and `petease_sandbox_order_events`.
- Vercel `DATABASE_URL` and PayPal Sandbox variables are Secrets, scoped only to Preview deployments for the `paypal-sandbox-checkout` Git branch.
- `PAYPAL_SANDBOX_WEBHOOK_ID` must be configured as a Preview-only Secret for the same Git branch after registering the sandbox webhook URL. The handler fails closed until it is present.
- `PETEASE_ADMIN_TOKEN` must be configured as a strong Preview-only Secret before using the protected CJ order-status endpoint.
- The connection string is never stored in GitHub or frontend code.
- The API uses the `pg` driver with a small, lazily initialized connection pool.

The order tables enforce sandbox-only environment/provider values, the fixed SKU and USD 17.99 unit price, and a maximum quantity of 10. Event summaries must not contain raw webhook payloads, addresses, payment instrument data, or credentials.

## Current product and pricing reference

- Storefront display price: USD 17.99 (planned; not a validated final price).
- Example supplier cost for one White / Orange unit shipped by CJPacket Ordinary to New York, NY 10001: USD 8.66 (USD 1.39 product + USD 7.27 shipping).
- The USD 9.33 difference is gross margin before payment fees, taxes, refunds, advertising, customer support and other expenses. It is not net profit.
- CJ stock, prices and shipping quotes can change. Factory inventory is not the same as CJ warehouse inventory.

## Current readiness and remaining work

- Storefront and PayPal are preview/Sandbox only.
- CJ product and order-status integrations are read-only; they do not create supplier orders.
- The protected CJ order-status endpoint exposes only tracking/status data and requires an admin bearer token.
- The Neon schema and sandbox persistence handlers are implemented on the development branch.
- GitHub Actions syntax/dependency checks have passed on the last checked commit.
- The API and storefront Preview deployments are READY for commit `52b4e80d16735195cb1a41d7350a37e985d83f05`.
- The PayPal Sandbox webhook handler is deployed as code but is not configured or end-to-end tested; it requires `PAYPAL_SANDBOX_WEBHOOK_ID`.
- Vercel team SSO protects the Preview API. The unauthenticated GitHub runner cannot reach its JSON endpoints; a signed-in, adult-supervised browser test is still required.
- The automated suite passes 23/23 unit tests. These tests mock external payment and database calls; they are not a buyer-approval/capture test.
- Refund handling, shipping-address collection, tax/compliance, customer support and CJ order fulfillment are not implemented.
- No live payment or customer order is accepted.

## Before accepting any real orders

1. Use an authorized, signed-in Preview browser session to complete a PayPal Sandbox buyer-approval and capture test.
2. Register the PayPal Sandbox webhook, configure its ID as a Preview-only Secret, and verify signature validation and reconciliation end to end.
3. Add refund handling and continue testing durable reconciliation and idempotency.
4. Confirm exact product specifications, selected variant, current CJ warehouse inventory, and destination-specific shipping.
5. Implement secure CJ order submission and supplier status/tracking updates, with duplicate-order protection and adult review.
6. Confirm commercial-use permission for supplier images and videos.
7. Set a final retail price based on landed cost, fees, taxes, refunds, and support costs.
8. Complete adult-managed business, payment-provider, and legal/compliance setup.
9. Collect only necessary customer information and protect it appropriately.
10. Publish accurate contact, shipping, returns, privacy, and terms information.
11. Complete an adult-led production review before considering any live payments.

Never commit supplier or payment secrets. Store them only as encrypted Vercel environment variables managed by an authorized adult. Never enable live payments or supplier orders as part of this development branch.
