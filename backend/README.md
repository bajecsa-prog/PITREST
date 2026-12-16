# PetEase API

Separate serverless API project for the PetEase storefront.

## Endpoints

- `GET /api/health` — basic service status.
- `POST /api/orders` — deliberately returns HTTP 503 until the complete order flow is implemented.

## Safety status

Checkout is disabled. This API does not accept orders, collect payment details, store customer data, or call CJdropshipping.

Before enabling orders, implement and test:
1. Verified payment-provider webhooks (never trust a browser success redirect).
2. Durable order storage and idempotency.
3. Server-side product/variant and price validation.
4. CJdropshipping order creation with server-only credentials.
5. Supplier payment/fulfillment handling and order-status updates.
6. Privacy, shipping, refund, and customer-support requirements.

Never commit supplier or payment secrets to this repository. Store them only as encrypted Vercel environment variables managed by an authorized adult account holder.
