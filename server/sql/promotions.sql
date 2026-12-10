
CREATE TABLE promotions (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  trigger_type VARCHAR(10) NOT NULL CHECK (trigger_type IN ('AUTOMATIC', 'CODE')),
  code VARCHAR(30) UNIQUE,
  discount_type VARCHAR(15) NOT NULL CHECK (discount_type IN ('PERCENT', 'FLAT', 'FREE_SHIPPING', 'MULTI_BUY')),
  discount_value NUMERIC(10,2),
  max_discount NUMERIC(10,2),
  bundle_quantity INT,
  bundle_price NUMERIC(10,2),
  min_order_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  combinable BOOLEAN NOT NULL DEFAULT FALSE,
  priority INT NOT NULL DEFAULT 100,
  first_order_only BOOLEAN NOT NULL DEFAULT FALSE,
  logged_in_only BOOLEAN NOT NULL DEFAULT FALSE,
  starts_at TIMESTAMP NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMP,
  usage_limit INT,
  per_customer_limit INT,
  used_count INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CHECK ((trigger_type = 'CODE' AND code IS NOT NULL) OR (trigger_type = 'AUTOMATIC' AND code IS NULL)),
  CHECK (discount_type <> 'PERCENT' OR (discount_value > 0 AND discount_value <= 100)),
  CHECK (discount_type <> 'FLAT' OR discount_value > 0),
  CHECK (discount_type <> 'MULTI_BUY' OR (bundle_quantity >= 2 AND bundle_price > 0))
);

CREATE TABLE promotion_categories (
  promotion_id INT NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
  category_id INT NOT NULL REFERENCES categories(id),
  rule VARCHAR(10) NOT NULL CHECK (rule IN ('INCLUDE', 'EXCLUDE')),
  PRIMARY KEY (promotion_id, category_id)
);

CREATE TABLE promotion_redemptions (
  id SERIAL PRIMARY KEY,
  promotion_id INT NOT NULL REFERENCES promotions(id),
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id),
  guest_email VARCHAR(150),
  discount_amount NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (promotion_id, order_id)
);
CREATE INDEX idx_redemptions_promo_user ON promotion_redemptions (promotion_id, user_id);
CREATE INDEX idx_redemptions_promo_guest ON promotion_redemptions (promotion_id, guest_email);

-- Admin settings used by checkout
INSERT INTO store_settings (key, value) VALUES ('shipping_fee', '99') ON CONFLICT (key) DO NOTHING;
INSERT INTO store_settings (key, value) VALUES ('promos_enabled', 'true') ON CONFLICT (key) DO NOTHING;

-- Order columns used by checkout (safe if they already exist)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_fee NUMERIC(10,2) NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_discount NUMERIC(10,2) NOT NULL DEFAULT 0;

-- Sample promos
INSERT INTO promotions (name, trigger_type, discount_type, discount_value, combinable, priority)
VALUES ('Tops 40% off', 'AUTOMATIC', 'PERCENT', 40, FALSE, 200);

INSERT INTO promotions (name, trigger_type, code, discount_type, discount_value, max_discount,
  min_order_amount, combinable, priority, first_order_only, per_customer_limit)
VALUES ('Welcome 10% off', 'CODE', 'WELCOME10', 'PERCENT', 10, 200, 500, TRUE, 100, TRUE, 1);

INSERT INTO promotions (name, trigger_type, discount_type, bundle_quantity, bundle_price, combinable, priority)
VALUES ('Slippers 2 for ₹500', 'AUTOMATIC', 'MULTI_BUY', 2, 500, TRUE, 150);

INSERT INTO promotions (name, trigger_type, discount_type, min_order_amount, combinable, priority)
VALUES ('Free shipping on ₹999+', 'AUTOMATIC', 'FREE_SHIPPING', 999, TRUE, 100);

INSERT INTO promotion_categories (promotion_id, category_id, rule)
SELECT p.id, c.id, 'INCLUDE' FROM promotions p, categories c
WHERE p.name = 'Tops 40% off' AND c.name = 'Tops';

INSERT INTO promotion_categories (promotion_id, category_id, rule)
SELECT p.id, c.id, 'INCLUDE' FROM promotions p, categories c
WHERE p.name = 'Slippers 2 for ₹500' AND c.name = 'Slippers';

SELECT id, name, trigger_type, discount_type FROM promotions;