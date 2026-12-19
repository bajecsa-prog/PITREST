# PetEase API

Separate serverless API for the PetEase storefront.

## Endpoints

- `GET /api/health` — basic service status only; it does not indicate that checkout is ready.
- `GET /api/cj-health` — authenticates with CJ using the server-side API key and returns a sanitized status.
- `GET /api/cj-product` — read-only product, variant, inventory, and example US shipping lookup. It does not create supplier orders or return credentials.
- `GET /api/admin-order-status?orderId=...` — read-only Neon Sandbox order summary. Requires a strong `PETEASE_ADMIN_TOKEN`, rejects browser-origin requests, and returns an allowlisted summary.
- `GET /api/cj-order-status?orderId=...` — protected, read-only CJ order lookup. Requires `Authorization: Bearer <PETEASE_ADMIN_TOKEN>`; returns status/tracking fields only.
- `GET /api/paypal-config` — returns the PayPal Sandbox client ID only when Sandbox is enabled and the request comes from the dedicated Preview storefront origin.
- `POST /api/paypal-create-order` — creates a PayPal Sandbox order and records it in Neon before returning the order ID.
- `POST /api/paypal-capture-order` — validates and captures a Sandbox order, then records the capture in Neon.
- `POST /api/paypal-refund-order` — admin-only full Sandbox refund. Requires a strong admin token, Sandbox enabled, and a separate `PAYPAL_SANDBOX_REFUNDS_ENABLED=true` opt-in. It is not exposed in the storefront; keep it disabled except during a deliberate adult-supervised test.
- `POST /api/paypal-webhook` — verifies PayPal webhook signatures, reconciles completed Sandbox captures/refunds against PayPal's Sandbox API, and stores sanitized events idempotently.
- `POST /api/orders` — deliberately returns HTTP 503. Real checkout and supplier fulfillment are not open.

## Current verified deployment state (17 December 2026)

- Git branch: `paypal-sandbox-checkout`.
- Deployed API commit before this documentation update: `4d4b6d3f1bb103c7aa5d35da785dd63579966db0`.
- Latest API deployment checked: `dpl_6NqQtvK4TxLJSKbz5SkDy1gsYoGz`, state `READY`.
- `https://petease-api.vercel.app/api/health` returned HTTP 200 and reported `checkout: disabled` and `supplierIntegration: read-only`.
- CJ API authentication and the exact selected product/variant lookup succeeded. The sample shipping quote to New York, NY 10001 returned CJPacket Ordinary at USD 7.27 with a quoted 4–9 day estimate. These quotes can change and are not delivery promises.
- For the selected SKU, CJ reported 0 units of CJ warehouse inventory; the quantities shown were factory inventory only. The storefront must never describe factory stock as warehouse-ready stock.
- The Preview storefront HTML and JavaScript returned HTTP 200. The browser's PayPal Sandbox control remains conditional on the Preview page successfully calling `/api/paypal-config` from its approved origin.
- GitHub Actions run #99 (run ID `50124071488`) completed successfully: 49 tests passed, zero failed, and storefront/API syntax and production checkout-disabled checks passed. Automated tests are not a live PayPal checkout test.
- The existing PayPal Sandbox webhook URL and the two required event subscriptions have been confirmed by the account owner. A signed, delivered webhook has not yet been exercised end to end.
- Neon Sandbox currently contains one order row in `created` state and one `sandbox.order.created` event. No capture ID is stored for that row; it is not a completed payment and no supplier order was submitted.
- The `petease-api.vercel.app` alias points to the checked Preview API deployment so the Preview storefront and PayPal Sandbox webhook can reach it. Do not disable Vercel SSO on generated Preview URLs. Restore the domain to the appropriate Production deployment as part of a separately reviewed launch process.

## Environment and secret handling

The Vercel `petease-api` project has the Sandbox variables scoped to Preview deployments for branch `paypal-sandbox-checkout`. The checked variable names include `CJ_API_KEY`, `PETEASE_ADMIN_TOKEN`, `PAYPAL_SANDBOX_WEBHOOK_ID`, `DATABASE_URL`, `PAYPAL_SANDBOX_CLIENT_ID`, `PAYPAL_SANDBOX_CLIENT_SECRET`, and `PAYPAL_SANDBOX_ENABLED`. Secret values have not been read or printed. No Production environment variables were found in the last environment-scope check.

**Credential warning:** the CJ key currently configured was previously exposed in an earlier conversation and should be rotated by the account owner before any real business use. Do not put keys, tokens, PayPal secrets, or database URLs in GitHub, storefront code, chat, screenshots, or logs. Store them only as encrypted Vercel secrets managed by the responsible adult.

`PAYPAL_SANDBOX_REFUNDS_ENABLED` remains unset/disabled. Do not enable it without an adult-supervised, planned Sandbox refund test. Never use live PayPal credentials in this development branch.

## Neon Sandbox

- Neon project: `petease`; isolated branch: `petease-sandbox`; database: `neondb`.
- Tables: `petease_sandbox_orders` and `petease_sandbox_order_events`.
- Constraints enforce Sandbox environment/provider, the fixed SKU, USD currency, unit price USD 17.99, and quantity 1–10.
- The production/default Neon branch was left untouched. Never store or query real customer data in this Sandbox branch.

## Product and price reference

- Current storefront display price: USD 17.99 (planned, not a validated final price).
- Sample supplier price: USD 1.39 for one White / Orange unit.
- Example shipping quote to New York, NY 10001: USD 7.27 via CJPacket Ordinary.
- The USD 9.33 difference between the USD 17.99 display price and the USD 8.66 sample landed supplier quote is gross difference only, before payment fees, taxes, refunds, advertising, support, or other expenses. It is not net profit.
- Supplier prices, inventory, and shipping availability/quotes can change.

## Remaining work before any launch

1. Complete an adult-supervised PayPal Sandbox buyer approval and capture from the Preview storefront.
2. Confirm that the payment becomes `completed` in Neon and that a real signed Sandbox webhook is delivered, verified, and reconciled.
3. Confirm the Sandbox refund flow only in a deliberate adult-supervised test; keep the refund opt-in disabled otherwise.
4. Resolve the product's unavailable CJ warehouse stock and re-check current inventory and destination-specific shipping.
5. Verify product specifications and care instructions for the exact chosen variant.
6. Confirm permission to use supplier images/video commercially.
7. Implement and review secure customer address collection, destination-based shipping calculation, tax handling, order notifications, customer support, and privacy controls before accepting orders.
8. Design supplier order submission and tracking with duplicate-order protection and adult review. This branch does not submit supplier orders.
9. Complete adult-managed business, payment-provider eligibility, tax, and legal/compliance review.
10. Publish accurate contact, shipping, returns, privacy, and terms information.
11. Review the Production deployment, environment variables, domain routing, monitoring, and rollback plan separately before considering live payments.

## Safety boundaries

- Public storefront checkout remains disabled.
- PayPal controls are Sandbox-only and must stay isolated to the dedicated Preview storefront.
- CJ product, inventory, shipping, and order-status integrations are read-only.
- No real customer payments, live orders, or supplier orders are accepted or submitted.
- Do not merge the development pull request or enable live services as part of routine testing.

## Sandbox CJ submission (off by default, dry-run unless an adult approves)

See `SANDBOX_TEST.md` for the exact migration and supervised-test steps.

| `CJ_ORDER_SUBMISSION_ENABLED` | `CJ_ORDER_CREATION_APPROVAL` | Result after a verified payment |
|---|---|---|
| unset / not `true` | any | Nothing. CJ is never contacted. |
| `true` | unset or any other value | **Dry run.** Validates address, stock (read-only CJ call) and carrier, stores status `dry_run`. Never calls CJ order creation. |
| `true` | exact approval phrase in `lib/cj-client.js` | Sends one `isSandbox: 1` order to CJ. Needs an adult's approval. |

`POST /api/admin-cj-submit` (admin bearer token, no browser origin) with `{orderId, action: "submit"|"sync"}` retries or syncs tracking.
