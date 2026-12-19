-- PetEase sandbox-only order persistence draft.
-- Apply only to a dedicated sandbox database after an adult account holder creates it.
-- Do not use this schema as authorization to accept real payments or supplier orders.

BEGIN;

CREATE TABLE IF NOT EXISTS petease_sandbox_orders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  environment TEXT NOT NULL DEFAULT 'sandbox'
    CHECK (environment = 'sandbox'),
  provider TEXT NOT NULL DEFAULT 'paypal'
    CHECK (provider = 'paypal'),
  paypal_order_id TEXT NOT NULL UNIQUE,
  paypal_capture_id TEXT UNIQUE,
  sku TEXT NOT NULL
    CHECK (sku = 'CJMY200580801AZ'),
  quantity INTEGER NOT NULL
    CHECK (quantity BETWEEN 1 AND 10),
  currency CHAR(3) NOT NULL DEFAULT 'USD'
    CHECK (currency = 'USD'),
  amount NUMERIC(10, 2) NOT NULL
    CHECK (amount > 0 AND amount = ROUND(17.99 * quantity, 2)),
  payment_status TEXT NOT NULL DEFAULT 'created'
    CHECK (payment_status IN ('created', 'approved', 'completed', 'failed', 'refunded')),
  supplier_status TEXT NOT NULL DEFAULT 'not_submitted'
    CHECK (supplier_status IN ('not_submitted', 'sandbox_only', 'pending_review')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  captured_at TIMESTAMPTZ,
  CONSTRAINT completed_requires_capture
    CHECK (payment_status <> 'completed' OR paypal_capture_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS petease_sandbox_orders_created_at_idx
  ON petease_sandbox_orders (created_at DESC);

CREATE TABLE IF NOT EXISTS petease_sandbox_order_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES petease_sandbox_orders(id) ON DELETE RESTRICT,
  provider_event_id TEXT UNIQUE,
  event_type TEXT NOT NULL,
  -- Store only a sanitized summary. Never store raw webhook payloads, credentials,
  -- customer addresses, payment instrument data, or access tokens here.
  summary JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS petease_sandbox_order_events_order_idx
  ON petease_sandbox_order_events (order_id, created_at);

-- Shipping address for fulfillment only. Sandbox/test data; keep out of logs and events.
CREATE TABLE IF NOT EXISTS petease_sandbox_order_addresses (
  order_id BIGINT PRIMARY KEY REFERENCES petease_sandbox_orders(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  line1 TEXT NOT NULL,
  line2 TEXT,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  country_code CHAR(2) NOT NULL CHECK (country_code = 'US'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Added by migrations/002 (buyer email + CJ order tracking):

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
