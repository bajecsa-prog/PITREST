-- PetEase sandbox only. Run on the Neon "petease-sandbox" branch BEFORE deploying the code that uses it.
BEGIN;

ALTER TABLE petease_sandbox_order_addresses ADD COLUMN IF NOT EXISTS buyer_email TEXT;

CREATE TABLE IF NOT EXISTS petease_sandbox_cj_orders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id BIGINT NOT NULL UNIQUE REFERENCES petease_sandbox_orders(id) ON DELETE RESTRICT,
  cj_order_number TEXT NOT NULL UNIQUE,
  cj_order_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'dry_run', 'submitted', 'failed', 'blocked')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error_code TEXT,
  logistic_name TEXT,
  cj_status TEXT,
  tracking_number TEXT,
  tracking_url TEXT,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
