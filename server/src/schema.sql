CREATE TABLE IF NOT EXISTS hotels (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  gstin         TEXT,
  city          TEXT NOT NULL,
  api_key       TEXT NOT NULL UNIQUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff (
  id            SERIAL PRIMARY KEY,
  hotel_id      INT NOT NULL REFERENCES hotels(id),
  name          TEXT NOT NULL,
  pin_hash      TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('owner','manager','waiter','cashier')),
  active        BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS menu_items (
  id            SERIAL PRIMARY KEY,
  hotel_id      INT NOT NULL REFERENCES hotels(id),
  name          TEXT NOT NULL,
  price_paise   INT NOT NULL CHECK (price_paise >= 0),
  gst_rate_bp   INT NOT NULL DEFAULT 500,          -- basis points: 500 = 5%
  hsn_sac       TEXT,
  category      TEXT NOT NULL DEFAULT 'food',
  available     BOOLEAN NOT NULL DEFAULT true,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (hotel_id, name)
);

CREATE TABLE IF NOT EXISTS customers (
  id            SERIAL PRIMARY KEY,
  phone         TEXT NOT NULL UNIQUE,
  verified_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS otp_codes (
  phone         TEXT PRIMARY KEY,
  code_hash     TEXT NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  attempts      INT NOT NULL DEFAULT 0,
  requested_at  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS auth_attempts (
  scope         TEXT NOT NULL,
  attempted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, attempted_at)
);

ALTER TABLE otp_codes ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS orders (
  id            SERIAL PRIMARY KEY,
  hotel_id      INT NOT NULL REFERENCES hotels(id),
  table_ref     TEXT NOT NULL,
  customer_id   INT REFERENCES customers(id),
  status        TEXT NOT NULL DEFAULT 'OPEN'
                CHECK (status IN ('OPEN','BILLED','PAID','VOID')),
  version       INT NOT NULL DEFAULT 0,             -- increments per event; WS resync cursor
  created_by    INT REFERENCES staff(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
  id            SERIAL PRIMARY KEY,
  order_id      INT NOT NULL REFERENCES orders(id),
  menu_item_id  INT NOT NULL REFERENCES menu_items(id),
  name_snapshot TEXT NOT NULL,
  unit_paise    INT NOT NULL,
  qty           INT NOT NULL CHECK (qty > 0),
  gst_rate_bp   INT NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (order_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS payments (
  id            SERIAL PRIMARY KEY,
  order_id      INT NOT NULL REFERENCES orders(id),
  provider      TEXT NOT NULL DEFAULT 'razorpay',
  provider_ref  TEXT UNIQUE,                        -- razorpay order id
  provider_payment_id TEXT UNIQUE,                  -- razorpay payment id
  amount_paise  INT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('CREATED','PAID','FAILED','REFUNDED')),
  method        TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at       TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_log (
  id            BIGSERIAL PRIMARY KEY,
  actor_type    TEXT NOT NULL,                      -- staff | system | customer
  actor_id      INT,
  action        TEXT NOT NULL,
  entity        TEXT NOT NULL,
  entity_id     INT,
  detail        JSONB NOT NULL DEFAULT '{}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_hotel_status ON orders(hotel_id, status);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity, entity_id);

CREATE TABLE IF NOT EXISTS report_backups (
  id            BIGSERIAL PRIMARY KEY,
  hotel_id      INT NOT NULL REFERENCES hotels(id),
  period_type   TEXT NOT NULL CHECK (period_type IN ('daily','monthly','yearly')),
  period_bucket TEXT NOT NULL,
  file_path     TEXT NOT NULL,
  row_count     INT NOT NULL DEFAULT 0,
  generated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (hotel_id, period_type, period_bucket)
);

-- v2: kitchen item states, chef role, direct UPI payments (idempotent)
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS upi_id TEXT;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ORDERED';
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS state_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE staff DROP CONSTRAINT IF EXISTS staff_role_check;
ALTER TABLE staff ADD CONSTRAINT staff_role_check
  CHECK (role IN ('owner','manager','waiter','cashier','chef'));

-- v2.1: bifurcated menu categories (idempotent)
UPDATE menu_items SET category = 'Lunch' WHERE category NOT IN ('Beverages','Breakfast','Lunch','Dinner');
ALTER TABLE menu_items DROP CONSTRAINT IF EXISTS menu_items_category_check;
ALTER TABLE menu_items ADD CONSTRAINT menu_items_category_check
  CHECK (category IN ('Beverages','Breakfast','Lunch','Dinner'));

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_status_check;
ALTER TABLE order_items ADD CONSTRAINT order_items_status_check
  CHECK (status IN ('ORDERED','SERVED','COMPLETED'));

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_provider_ref_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_razorpay_provider_ref
  ON payments(provider_ref) WHERE provider = 'razorpay' AND provider_ref IS NOT NULL;

ALTER TABLE menu_items DROP CONSTRAINT IF EXISTS menu_items_price_check;
ALTER TABLE menu_items ADD CONSTRAINT menu_items_price_check
  CHECK (price_paise BETWEEN 0 AND 99999999);
ALTER TABLE menu_items DROP CONSTRAINT IF EXISTS menu_items_gst_check;
ALTER TABLE menu_items ADD CONSTRAINT menu_items_gst_check
  CHECK (gst_rate_bp BETWEEN 0 AND 10000);
ALTER TABLE menu_items DROP CONSTRAINT IF EXISTS menu_items_name_length_check;
ALTER TABLE menu_items ADD CONSTRAINT menu_items_name_length_check
  CHECK (length(name) BETWEEN 1 AND 120);
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_table_ref_length_check;
ALTER TABLE orders ADD CONSTRAINT orders_table_ref_length_check
  CHECK (length(table_ref) BETWEEN 1 AND 80);
