

CREATE TABLE site_banners (
  id SERIAL PRIMARY KEY,
  placement VARCHAR(20) NOT NULL DEFAULT 'TOP_STRIP' CHECK (placement IN ('TOP_STRIP', 'HERO')),
  highlight VARCHAR(40),
  title VARCHAR(80),
  message VARCHAR(200) NOT NULL,
  link_label VARCHAR(30),
  link_url VARCHAR(300),
  image_path VARCHAR(300),
  show_countdown BOOLEAN NOT NULL DEFAULT FALSE,
  promotion_id INT REFERENCES promotions(id) ON DELETE SET NULL,
  priority INT NOT NULL DEFAULT 100,
  starts_at TIMESTAMP NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMP,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CHECK (link_url IS NULL OR link_url LIKE '/%')
);

INSERT INTO site_banners (placement, highlight, message, link_label, link_url, show_countdown, priority, ends_at) VALUES
('TOP_STRIP', 'Today only!', 'Tops 40% off', 'SHOP NOW', '/shop', TRUE, 300, date_trunc('day', NOW()) + INTERVAL '1 day'),
('TOP_STRIP', 'Doorbuster', 'Slippers 2 for ₹500', 'SHOP NOW', '/shop', FALSE, 200, NOW() + INTERVAL '7 days'),
('TOP_STRIP', NULL, 'Free shipping on orders above ₹999', NULL, NULL, FALSE, 100, NOW() + INTERVAL '7 days');

INSERT INTO site_banners (placement, highlight, title, message, link_label, link_url, image_path, priority, ends_at) VALUES
('HERO', 'New season', 'Warm colours for every day', 'Comfortable everyday fashion for the whole family.', 'Shop new arrivals', '/shop?sort=newest', 'hero/home-hero.jpg', 300, NOW() + INTERVAL '30 days'),
('HERO', 'Limited time', 'Tops at 40% off', 'Fresh tops for work and weekends, while stocks last.', 'Shop tops', '/shop', 'hero/sale-hero.jpg', 200, NOW() + INTERVAL '7 days'),
('HERO', 'Kids & teens', 'Comfy picks for school days', 'Soft fabrics, easy fits, everyday prices.', 'Browse all', '/shop', 'hero/kids-hero.jpg', 100, NOW() + INTERVAL '30 days');

SELECT id, placement, title FROM site_banners;