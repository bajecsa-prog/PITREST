# PetEase sandbox order database

This directory contains a PostgreSQL schema draft only. It does not create a database, connect to a provider, or enable checkout.

## Safety boundary

- Use a dedicated sandbox database only.
- The schema rejects any environment other than `sandbox`.
- It stores PayPal order/capture IDs, SKU, quantity, amount and status only.
- Do not store card data, access tokens, raw webhook bodies, customer addresses or unnecessary personal information.
- No supplier orders are created by this schema.

## Setup still required

An authorized adult must choose a PostgreSQL provider and create the database. Only then should the connection string be added as an encrypted Vercel environment variable named `DATABASE_URL`. Do not paste it into chat, commit it, or place it in frontend code.

Before this schema is applied or used by an API route, select and pin a serverless-compatible PostgreSQL driver, test connection pooling and migrations, then implement:
1. Verified PayPal webhook signature checks using the configured Sandbox webhook ID.
2. Idempotent order creation keyed by PayPal order ID and event ID.
3. Capture reconciliation so a browser closing after approval cannot lose an order.
4. Tests for duplicate events, duplicate captures, amount mismatch and unavailable database.
5. A fail-closed behavior that never reports an order as recorded when persistence fails.

This is not production-ready and must not be used to accept live payments.
