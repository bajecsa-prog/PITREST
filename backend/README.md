# PetEase API

Separate serverless API project for the PetEase storefront.

## Endpoints

- `GET /api/health` — basic service status.
- `GET /api/cj-health` — authenticates with CJ using the server-side API key and returns only a sanitized status.
- `GET /api/cj-product` — read-only lookup of PetEase by CJ product ID; fetches all variants, attaches available inventory data, and requests an example US shipping quote. Public response is edge-cached briefly to reduce supplier API calls. It never creates an order or returns access tokens.
- `GET /api/paypal-config` — exposes only the sandbox client ID when sandbox mode is explicitly enabled.\n- `POST /api/paypal-create-order` and `POST /api/paypal-capture-order` — sandbox-only PayPal v6 test flow, fixed to the PetEase item and USD 17.99 each. They use PayPal sandbox endpoints only.\n- `POST /api/orders` — deliberately returns HTTP 503; live checkout and live supplier fulfillment are not enabled.

## Current commercial readiness

- Store price shown: USD 17.99.
- Example supplier cost for one White / Orange unit shipped by CJPacket Ordinary to New York, NY 10001: USD 8.66 (USD 1.39 product + USD 7.27 shipping). This is an example only; destination-specific quotes can differ.
- The resulting USD 9.33 difference is gross margin before payment fees, taxes, refunds, advertising, and other expenses.

## Safety status

Live checkout remains disabled. The CJ product lookup is read-only. The optional PayPal test flow can only use PayPal's sandbox and cannot collect real money. No CJ fulfillment orders are created.

Before enabling orders, implement and test:
1. Verified payment-provider webhooks (never trust a browser success redirect).
2. Durable order storage and idempotency.
3. Server-side product/variant and price validation, plus live inventory and shipping checks.
4. CJdropshipping order creation with server-only credentials.
5. Supplier payment/fulfillment handling and order-status updates.
6. Privacy, shipping, refund, and customer-support requirements.

Never commit supplier or payment secrets to this repository. Store them only as encrypted Vercel environment variables managed by an authorized adult account holder. For sandbox testing only, configure `PAYPAL_SANDBOX_ENABLED=true`, `PAYPAL_SANDBOX_CLIENT_ID`, and `PAYPAL_SANDBOX_CLIENT_SECRET` in Vercel. Do not add live PayPal credentials or enable live mode. Sandbox endpoints are not a production-ready payment system: durable order records, webhook signature verification, refunds, shipping-address collection, tax/compliance and full fulfilment workflow are still required.
