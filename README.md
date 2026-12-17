# PetEase Storefront

A mobile-first storefront preview for the **PetEase 2-in-1 Pet Hair Removal Roller**.

## Project links

- Development branch: `paypal-sandbox-checkout`
- Storefront preview: https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app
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
- CJ endpoints perform read-only product, inventory and shipping checks.
- PayPal integration is Sandbox-only and restricted to the dedicated Vercel preview origin.
- Neon database branch `petease-sandbox` contains sandbox-only order and event tables.
- Vercel `DATABASE_URL` is a Secret scoped only to Preview deployments for the `paypal-sandbox-checkout` branch.
- PayPal Sandbox create/capture handlers now persist order records in Neon on the development branch.
- GitHub Actions dependency and syntax checks have passed on the latest verified commit.
- The API and storefront Preview deployments are READY for commit `f859429fcd5ac7f704ee2a5c76b2a718c8cc87d4`.
- Automated backend suite: 23/23 unit tests pass; the real PayPal Sandbox buyer-approval/capture test remains pending.
- The Preview API is protected by Vercel team SSO, so a signed-in, adult-supervised browser session is needed for the end-to-end test.
- The PayPal Sandbox webhook handler is implemented but still needs a Sandbox webhook ID and end-to-end verification. CJ supplier order/fulfillment is not implemented.
- Production checkout remains disabled.

## Files

- `index.html` — storefront markup
- `styles.css` — responsive styles
- `app.js` — cart interactions and preview-only Sandbox test UI
- `backend/api/` — serverless API handlers
- `backend/db/schema.sql` — sandbox-only order database schema

## Run locally

No frontend build step is required. Open `index.html` in a browser or serve the repository folder with a static file server.

## Before any real launch

An authorized adult must handle the business, payment provider, legal/compliance and customer-support setup. The project still needs verified payment webhooks, refund/reconciliation workflows, destination-specific shipping and inventory checks, supplier fulfillment, tracking, and published policies.

Never put API keys or payment secrets in frontend code, GitHub commits or chat. Do not enable live payments or place real supplier orders as part of this development work.
