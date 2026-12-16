# PetEase API

Separate serverless API project for the PetEase storefront.

## Endpoints

- `GET /api/health` — basic service status.
- `GET /api/cj-health` — authenticates with CJ using the server-side API key and returns only a sanitized status.
- `GET /api/cj-product` — read-only lookup of PetEase by CJ product ID; fetches all variants first, then attaches US inventory where available. It never creates an order or returns access tokens.
- `POST /api/orders` — deliberately returns HTTP 503 until the complete order flow is implemented.

## Safety status

Checkout remains disabled. The product lookup is read-only. This API does not accept paid orders, collect payment details, or create CJ fulfillment orders.

Before enabling orders, implement and test:
1. Verified payment-provider webhooks (never trust a browser success redirect).
2. Durable order storage and idempotency.
3. Server-side product/variant and price validation, plus live inventory and shipping checks.
4. CJdropshipping order creation with server-only credentials.
5. Supplier payment/fulfillment handling and order-status updates.
6. Privacy, shipping, refund, and customer-support requirements.

Never commit supplier or payment secrets to this repository. Store them only as encrypted Vercel environment variables managed by an authorized adult account holder.
