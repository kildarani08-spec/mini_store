BEGIN;

-- 1. Clear TEST data that points to the old variants (practice DB only!)
TRUNCATE cart_items, promotion_redemptions, payments, order_items, orders RESTART IDENTITY CASCADE;

-- 2. Remove the old variants
DELETE FROM product_variants;
ALTER SEQUENCE product_variants_id_seq RESTART WITH 1;

-- 3. Photos per color (real sites: the photo changes when you pick a color)
CREATE TABLE IF NOT EXISTS product_images (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  color VARCHAR(30) NOT NULL,
  image_path VARCHAR(300) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0
);
DELETE FROM product_images;

-- 4. Clothing (products 1–4): sizes S–XXL
INSERT INTO product_variants (product_id, sku, size, color, stock)
SELECT v.product_id,
       v.prefix || '-' || UPPER(LEFT(v.color, 3)) || '-' || s.size,
       s.size,
       v.color,
       CASE
         WHEN (v.product_id + v.color_no + s.pos) % 6 = 0 THEN 0        -- sold out
         WHEN (v.product_id + v.color_no + s.pos) % 6 = 1 THEN 3        -- low stock
         ELSE 10 + s.pos * 2                                            -- in stock
       END
FROM (VALUES
  (1, 'TOP1', 'Red', 1),   (1, 'TOP1', 'Blue', 2),
  (2, 'TSH2', 'Red', 1),   (2, 'TSH2', 'White', 2),
  (3, 'PAL3', 'Blue', 1),  (3, 'PAL3', 'Pink', 2),
  (4, 'JNS4', 'White', 1), (4, 'JNS4', 'Black', 2)
) AS v(product_id, prefix, color, color_no)
CROSS JOIN (VALUES ('S', 1), ('M', 2), ('L', 3), ('XL', 4), ('XXL', 5)) AS s(size, pos)
ORDER BY v.product_id, v.color_no, s.pos;

-- 5. Footwear (products 5–8): sizes 6–10
INSERT INTO product_variants (product_id, sku, size, color, stock)
SELECT v.product_id,
       v.prefix || '-' || UPPER(LEFT(v.color, 3)) || '-' || s.size,
       s.size,
       v.color,
       CASE
         WHEN (v.product_id + v.color_no + s.pos) % 6 = 0 THEN 0
         WHEN (v.product_id + v.color_no + s.pos) % 6 = 1 THEN 2
         ELSE 8 + s.pos
       END
FROM (VALUES
  (5, 'CSH5', 'Blue', 1),  (5, 'CSH5', 'White', 2),
  (6, 'RSH6', 'Blue', 1),  (6, 'RSH6', 'Grey', 2),
  (7, 'FLP7', 'Black', 1), (7, 'FLP7', 'Pink', 2),
  (8, 'SLP8', 'Red', 1),   (8, 'SLP8', 'Grey', 2)
) AS v(product_id, prefix, color, color_no)
CROSS JOIN (VALUES ('6', 1), ('7', 2), ('8', 3), ('9', 4), ('10', 5)) AS s(size, pos)
ORDER BY v.product_id, v.color_no, s.pos;

-- 6. One photo per color (your file names)
INSERT INTO product_images (product_id, color, image_path, sort_order) VALUES
(1, 'Red',   'products/girls-floral-top-red.jpg', 0),
(1, 'Blue',  'products/girls-floral-top-blue.jpg', 0),
(2, 'Red',   'products/boys-cotton-tshirt-red.jpg', 0),
(2, 'White', 'products/boys-cotton-tshirt-white.jpg', 0),
(3, 'Blue',  'products/girls-palazzo-pant-blue.jpg', 0),
(3, 'Pink',  'products/girls-palazzo-pant-pink.jpg', 0),
(4, 'White', 'products/boys-slim-jeans-white.jpg', 0),
(4, 'Black', 'products/boys-slim-jeans-black.jpg', 0),
(5, 'Blue',  'products/girls-casual-shoes-blue.jpg', 0),
(5, 'White', 'products/girls-casual-shoes-white.jpg', 0),
(6, 'Blue',  'products/boys-running-shoes-blue.jpg', 0),
(6, 'Grey',  'products/boys-running-shoes-grey.jpg', 0),
(7, 'Black', 'products/girls-flip-flops-black.jpg', 0),
(7, 'Pink',  'products/girls-flip-flops-pink.jpg', 0),
(8, 'Red',   'products/boys-home-slippers-red.jpg', 0),
(8, 'Grey',  'products/boys-home-slippers-grey.jpg', 0);

-- 7. The shop card photo = the first color's photo
UPDATE products SET image_url = (
  SELECT pi.image_path FROM product_images pi
  WHERE pi.product_id = products.id
  ORDER BY pi.id LIMIT 1
);

COMMIT;

-- Check: each product → 2 colors × 5 sizes
SELECT p.id, p.name, v.color, COUNT(*) AS sizes, SUM(v.stock) AS total_stock
FROM product_variants v JOIN products p ON p.id = v.product_id
GROUP BY p.id, p.name, v.color ORDER BY p.id, v.color;