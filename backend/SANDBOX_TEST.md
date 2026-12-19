# PetEase Sandbox: migration and supervised test

Sandbox only. Nothing here touches Production, live PayPal, or places a CJ supplier order.

## 1. Apply the database migration (adult, in Neon)
1. Neon console -> project `petease` -> branch **`petease-sandbox`** (not `production`).
2. SQL Editor -> paste all of `backend/db/migrations/002_cj_orders_and_buyer_email.sql` -> Run.
3. Verify (should show the table name and `1`):
   `SELECT to_regclass('petease_sandbox_cj_orders'), (SELECT COUNT(*) FROM information_schema.columns WHERE table_name='petease_sandbox_order_addresses' AND column_name='buyer_email');`

Do this **before** the test: the capture code now saves the buyer email and fails without the new column.
What it does: adds `buyer_email` to the address table and creates `petease_sandbox_cj_orders` (one row per order, CJ order ID, status, retry count, tracking). It deletes and rewrites nothing, and only touches `petease_sandbox_*` tables.

## 2. Preview environment (Vercel project `petease-api`, Preview, branch `paypal-sandbox-checkout`)
Add: `CJ_ORDER_SUBMISSION_ENABLED=true` and `CJ_LOGISTIC_NAME=CJPacket Ordinary`. Then redeploy the branch.
Do **not** set `CJ_ORDER_CREATION_APPROVAL` or `CJ_FACTORY_FULFILLMENT_CONFIRMED`. That keeps CJ in dry-run: no supplier order can be created.

## 3. Supervised test
1. Open the preview storefront, add 1 item, pay with the PayPal Sandbox buyer (needs a US shipping address).
2. PayPal developer dashboard -> your webhook -> event history: `PAYMENT.CAPTURE.COMPLETED` must show a 2xx response. If it shows 401, Vercel deployment protection is blocking PayPal.
3. Check the order without exposing personal data, in the Neon SQL editor on `petease-sandbox`:
   `SELECT o.paypal_order_id, o.payment_status, c.status, c.last_error_code FROM petease_sandbox_orders o LEFT JOIN petease_sandbox_cj_orders c ON c.order_id=o.id ORDER BY o.id DESC LIMIT 5;`
4. Expected: `completed` and CJ status `dry_run`. `blocked` or `failed` shows the reason in `last_error_code`.

Real CJ ordering (sandbox or not) stays off until CJ confirms factory-stock ordering in writing and an adult approves it.
