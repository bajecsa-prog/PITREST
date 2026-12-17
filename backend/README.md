# PetEase API

Separate serverless API project for the PetEase storefront.

## Endpoints

- `GET /api/health` — basic service status only; it does not indicate checkout readiness.
- `GET /api/cj-health` — authenticates with CJ using the server-side API key and returns a sanitized status.
- `GET /api/cj-product` — read-only lookup of PetEase by CJ product ID; fetches variants, CJ warehouse inventory and an example US shipping quote for the approved storefront origins. The storefront displays the selected SKU's CJ US warehouse stock when available. It never creates an order or returns access tokens.
- `GET /api/admin-order-status?orderId=...` — read-only Neon Sandbox order summary. Requires a strong `PETEASE_ADMIN_TOKEN`, rejects browser-origin requests, and returns only allowlisted order fields without addresses, contact details, capture IDs, or raw events.
- `GET /api/cj-order-status?orderId=...` — protected, read-only CJ order lookup. Requires `Authorization: Bearer <PETEASE_ADMIN_TOKEN>`; returns only order status and tracking fields, not recipient details.
- `GET /api/paypal-config` — exposes the sandbox client ID only when sandbox mode is explicitly enabled and the request comes from the dedicated Preview storefront origin.
- `POST /api/paypal-create-order` — creates a PayPal Sandbox order and records it in Neon before returning the order ID.
- `POST /api/paypal-capture-order` — validates and captures a Sandbox order, then records its capture status in Neon.
- `POST /api/paypal-refund-order` — admin-only, full Sandbox refund for a completed order. Requires a strong `PETEASE_ADMIN_TOKEN`, `PAYPAL_SANDBOX_ENABLED=true`, and the separate `PAYPAL_SANDBOX_REFUNDS_ENABLED=true` opt-in. It rejects browser-origin requests, uses PayPal's idempotency header, and records a sanitized refund event. It is not exposed in the storefront.
- `POST /api/paypal-webhook` — preserves the original event JSON for PayPal signature verification, reconciles completed captures and completed refund notifications against PayPal's Sandbox API, and records sanitized events idempotently.
- `POST /api/orders` — deliberately returns HTTP 503. General checkout and supplier fulfillment are not open.

## Sandbox database

- Neon project: `petease`.
- Isolated branch: `petease-sandbox`.
- Database: `neondb`.
- Tables: `petease_sandbox_orders` and `petease_sandbox_order_events`.
- Vercel `DATABASE_URL` and PayPal Sandbox variables are Secrets, scoped only to Preview deployments for the `paypal-sandbox-checkout` Git branch.
- `CJ_API_KEY` must be configured as a newly rotated Preview-only Secret by the responsible adult before live CJ product/warehouse inventory lookups can work. The previously exposed CJ key must not be reused.
- `PAYPAL_SANDBOX_WEBHOOK_ID` must be configured as a Preview-only Secret for the same Git branch after an adult registers the Sandbox webhook URL. The handler fails closed until it is present.
- `PETEASE_ADMIN_TOKEN` must be configured as a strong, Preview-only Secret by the responsible adult before using the protected Neon order-status, CJ order-status, or Sandbox refund endpoints.
- `PAYPAL_SANDBOX_REFUNDS_ENABLED=true` is a separate Preview-only opt-in. Leave it unset until an adult is ready to test refunds.
- The connection string is never stored in GitHub or frontend code.
- The API uses the `pg` driver with a small, lazily initialized connection pool.

The order tables enforce sandbox-only environment/provider values, the fixed SKU and USD 17.99 unit price, and a maximum quantity of 10. Event summaries must not contain raw webhook payloads, addresses, payment instrument data, or credentials.

## Current product and pricing reference

- Storefront display price: USD 17.99 (planned; not a validated final price).
- Example supplier cost for one White / Orange unit shipped by CJPacket Ordinary to New York, NY 10001: USD 8.66 (USD 1.39 product + USD 7.27 shipping).
- The USD 9.33 difference is gross margin before payment fees, taxes, refunds, advertising, customer support and other expenses. It is not net profit.
- CJ stock, prices and shipping quotes can change. Factory inventory is not the same as CJ warehouse inventory.

## Current readiness and remaining work

- Storefront PayPal controls are Preview/Sandbox only. The public storefront never displays PayPal checkout.
- The storefront reads CJ warehouse inventory for the exact selected SKU and labels unknown/unavailable status conservatively. Factory inventory is not counted as CJ warehouse stock.
- CJ product, inventory, shipping-estimate and order-status integrations are read-only; they do not create supplier orders.
- The Preview cart now exposes the PayPal Sandbox button only after the server confirms Sandbox configuration; cart quantities outside the tested 1–10 range are blocked. Successful Sandbox capture clears the cart. No live payment controls are exposed.
- The Neon schema and sandbox persistence handlers are implemented on the development branch.
- The full-refund endpoint is Sandbox-only, administrator-authenticated, explicitly disabled unless separately opted in, and tested for authorization, origin rejection, amount checks, idempotency and pending/completed states.
- The read-only Neon order-status endpoint returns an allowlisted summary and has authorization/privacy tests.
- The webhook handler verifies the original event payload with PayPal and reconciles completed refund notifications against PayPal's Sandbox refund record. It still needs an actual Sandbox webhook subscription and signed-in end-to-end test.
- The current branch head `4e227cdd6cd064dcefa3d696d42d44666836e1d1` is deployed as READY Preview builds for both `petease-api` and `petease-preview` (17 December 2026). GitHub Actions workflow run #87 passed for that commit; automated CI is not a live PayPal test.
- Vercel SSO remains enabled on generated API Preview URLs. The storefront uses `https://petease-api.vercel.app`; before browser checkout or PayPal webhook tests, that project's public custom domain must be assigned to the current Sandbox Preview deployment. Do not disable SSO for generated Preview URLs.
- The API project's Preview branch currently has `DATABASE_URL`, `PAYPAL_SANDBOX_CLIENT_ID`, `PAYPAL_SANDBOX_CLIENT_SECRET`, and `PAYPAL_SANDBOX_ENABLED` configured for `paypal-sandbox-checkout`. No Production variables are configured for this Sandbox integration. `CJ_API_KEY`, `PETEASE_ADMIN_TOKEN`, and `PAYPAL_SANDBOX_WEBHOOK_ID` are still missing; keep refunds disabled until `PAYPAL_SANDBOX_REFUNDS_ENABLED` is deliberately configured by the responsible adult.
- Unit tests mock external PayPal and database calls; they are not live Sandbox end-to-end tests.
- Shipping-address collection, destination-specific shipping calculation at checkout, tax/compliance, customer support, customer notifications and CJ order fulfillment are not implemented.
- No live payment, real customer order, or supplier order is accepted.

## Before accepting any real orders

1. Have the responsible adult complete the signed-in PayPal Sandbox buyer-approval/capture test.
2. Have the responsible adult register the Sandbox webhook, configure its ID as a Preview-only Secret, and verify signature validation and reconciliation end to end.
3. Test an administrator-initiated full Sandbox refund in the Preview environment; keep the refund opt-in unset outside that test.
4. Confirm exact product specifications, selected variant, current CJ warehouse inventory, and destination-specific shipping.
5. Design and review secure CJ supplier order submission and tracking with duplicate-order protection. Do not send supplier orders from this development branch.
6. Confirm commercial-use permission for supplier images and videos.
7. Set a final retail price based on landed cost, fees, taxes, refunds, and support costs.
8. Complete adult-managed business, payment-provider, and legal/compliance setup.
9. Collect only necessary customer information and protect it appropriately.
10. Publish accurate contact, shipping, returns, privacy, and terms information.
11. Complete an adult-led production review before considering any live payments.

Never commit supplier or payment secrets. Store them only as encrypted Vercel environment variables managed by an authorized adult. Never enable live payments or supplier orders as part of this development branch.
