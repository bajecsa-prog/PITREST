# PetEase Storefront

A mobile-first storefront preview for the **PetEase 2-in-1 Pet Hair Removal Roller**.

## Project links

- Development branch: `paypal-sandbox-checkout`
- Storefront Preview: https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app
- Public static preview: https://bajecsa-prog.github.io/PITREST/
- Backend project: `petease-api`

## Product reference

- Supplier: CJdropshipping
- Product ID: `1777181071063396352`
- Selected variant SKU: `CJMY200580801AZ` (White / Orange)
- Planned storefront price: USD 17.99.
- Example supplier item price: USD 1.39.
- Example shipping quote to New York, NY 10001: USD 7.27.
- Example delivered supplier cost: USD 8.66. The USD 9.33 difference from the planned retail price is gross margin before fees, taxes, refunds, advertising and other costs; it is not net profit.

Prices, stock and shipping are subject to change. Factory inventory is not the same as CJ warehouse inventory.

## Current status

This is a storefront and Sandbox development project, not a live store.

- Cart interactions are implemented locally in the browser.
- CJ endpoints perform read-only product, inventory, shipping and protected tracking checks.
- PayPal integration is Sandbox-only and restricted to the dedicated Vercel Preview origin.
- Neon database branch `petease-sandbox` contains sandbox-only order and event tables.
- PayPal Sandbox create/capture handlers persist order records in Neon on the development branch.
- An administrator-only, read-only Neon order-status endpoint and a full-refund endpoint are implemented for PayPal Sandbox. It rejects browser-origin requests, requires a strong admin token, and has an additional `PAYPAL_SANDBOX_REFUNDS_ENABLED=true` opt-in. It is not exposed in the storefront.
- Latest verified GitHub Actions run before the new admin status endpoint: 31/31 backend tests passed. CI is being rerun for the latest addition.
- API and storefront Preview deployments are READY for branch commit `9bf72a991833ded6d6c94b1e686d33b70a44a2c3`.
- The admin status endpoint and refund endpoint are not linked from the storefront; both require adult-managed credentials. A real signed-in, adult-supervised PayPal Sandbox buyer-approval/capture/refund test remains pending. The webhook ID is not configured.
- The refund enable flag and admin token are not configured in Vercel, so the refund endpoint remains locked.
- CJ supplier order submission/fulfillment is not implemented. Production checkout remains disabled.

## Files

- `index.html` — storefront markup
- `styles.css` — responsive styles
- `app.js` — cart interactions and Preview-only Sandbox test UI
- `backend/api/` — serverless API handlers
- `backend/db/schema.sql` — sandbox-only order database schema

## Run locally

No frontend build step is required. Open `index.html` in a browser or serve the repository folder with a static file server.

## Before any real launch

An authorized adult must handle the business, payment provider, legal/compliance and customer-support setup. The project still needs signed-in Sandbox end-to-end tests, webhook registration and verification, secure customer shipping-address handling, supplier fulfillment and tracking, final pricing, and published policies.

Never put API keys or payment secrets in frontend code, GitHub commits or chat. Do not enable live payments or place real supplier orders as part of this development work.
