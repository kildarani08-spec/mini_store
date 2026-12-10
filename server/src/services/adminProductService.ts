import pool from "../db";
import { PRODUCT_IMAGE_URL_PREFIX, deleteProductImageFile } from "../lib/upload";

function fail(status: number, message: string) {
  return { ok: false, status: status, message: message };
}

// ---------- Categories (only the lowest level can hold products) ----------
// Dress → Tops, Pants   |   Footwear → Shoes, Slippers
export async function listCategories() {
  const result = await pool.query(
    `SELECT c.id, c.name, parent.name AS parent_name
     FROM categories c
     LEFT JOIN categories parent ON parent.id = c.parent_id
     WHERE NOT EXISTS (SELECT 1 FROM categories child WHERE child.parent_id = c.id)
     ORDER BY parent.name, c.name`
  );
  return result.rows;
}

// A product may only use a lowest-level category (not "Dress" or "Footwear")
async function isLeafCategory(categoryId: number) {
  const result = await pool.query(
    `SELECT 1 FROM categories c
     WHERE c.id = $1
       AND NOT EXISTS (SELECT 1 FROM categories child WHERE child.parent_id = c.id)`,
    [categoryId]
  );
  return result.rows.length > 0;
}

// ---------- List ----------
export async function listProducts(filters: { search?: string; categoryId?: number; status?: string; page: number; limit: number }) {
  const where: string[] = [];
  const params: any[] = [];

  // Search by name or SKU. Escape % and _ so they're treated as normal text
  if (filters.search !== undefined && filters.search !== "") {
    const escaped = filters.search.replace(/[\\%_]/g, function (character) {
      return "\\" + character;
    });
    params.push("%" + escaped + "%");
    const n = params.length;
    where.push("(p.name ILIKE $" + n + " OR EXISTS (SELECT 1 FROM product_variants sv WHERE sv.product_id = p.id AND sv.sku ILIKE $" + n + "))");
  }
  if (filters.categoryId !== undefined) {
    params.push(filters.categoryId);
    where.push("p.category_id = $" + params.length);
  }
  if (filters.status === "active") {
    where.push("p.is_active = true");
  } else if (filters.status === "hidden") {
    where.push("p.is_active = false");
  }

  let whereSql = "";
  if (where.length > 0) {
    whereSql = "WHERE " + where.join(" AND ");
  }

  params.push(filters.limit);
  const limitParam = params.length;
  params.push((filters.page - 1) * filters.limit);
  const offsetParam = params.length;

  const result = await pool.query(
    `SELECT p.id, p.name, p.price, p.is_active, c.name AS category_name,
            COALESCE(v.total_stock, 0) AS total_stock,
            COALESCE(v.variant_count, 0) AS variant_count,
            (SELECT i.image_path FROM product_images i
              WHERE i.product_id = p.id ORDER BY i.sort_order, i.id LIMIT 1) AS thumbnail,
            COUNT(*) OVER () AS total_count
     FROM products p
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN (
       SELECT product_id, SUM(stock) AS total_stock, COUNT(*) AS variant_count
       FROM product_variants GROUP BY product_id
     ) v ON v.product_id = p.id
     ${whereSql}
     ORDER BY p.id DESC
     LIMIT $${limitParam} OFFSET $${offsetParam}`,
    params
  );

  const products = [];
  for (let i = 0; i < result.rows.length; i++) {
    const row = result.rows[i];
    products.push({
      id: row.id,
      name: row.name,
      price: row.price,
      isActive: row.is_active,
      categoryName: row.category_name,
      totalStock: Number(row.total_stock),
      variantCount: Number(row.variant_count),
      thumbnail: row.thumbnail
    });
  }

  let total = 0;
  if (result.rows.length > 0) {
    total = Number(result.rows[0].total_count);
  }
  let totalPages = Math.ceil(total / filters.limit);
  if (totalPages < 1) {
    totalPages = 1;
  }

  return { products: products, total: total, page: filters.page, limit: filters.limit, totalPages: totalPages };
}

// ---------- One product (with variants + images) ----------
export async function getProduct(id: number) {
  const productResult = await pool.query(
    `SELECT p.id, p.name, p.category_id, c.name AS category_name, p.price, p.description,
            p.is_active, p.created_at, p.updated_at
     FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.id = $1`,
    [id]
  );
  if (productResult.rows.length === 0) {
    return null;
  }
  const row = productResult.rows[0];

  const variantResult = await pool.query(
    "SELECT id, sku, color, size, stock FROM product_variants WHERE product_id = $1 ORDER BY color, id",
    [id]
  );
  const imageResult = await pool.query(
    "SELECT id, color, image_path, sort_order FROM product_images WHERE product_id = $1 ORDER BY color, sort_order, id",
    [id]
  );

  const images = [];
  for (let i = 0; i < imageResult.rows.length; i++) {
    const image = imageResult.rows[i];
    images.push({ id: image.id, color: image.color, path: image.image_path, sortOrder: image.sort_order });
  }

  let description = "";
  if (row.description !== null) {
    description = row.description;
  }

  return {
    id: row.id,
    name: row.name,
    categoryId: row.category_id,
    categoryName: row.category_name,
    price: row.price,
    description: description,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    variants: variantResult.rows,
    images: images
  };
}

// ---------- Create ----------
export async function createProduct(data: { name: string; categoryId: number; price: number; description?: string; isActive: boolean }) {
  if ((await isLeafCategory(data.categoryId)) === false) {
    return fail(400, "Choose a category like Tops or Shoes, not a group");
  }

  // A brand-new product has no variants yet → it can't be Active
  if (data.isActive === true) {
    return fail(400, "Save the product as hidden first, add variants, then make it active");
  }

  let description = null;
  if (data.description !== undefined && data.description !== "") {
    description = data.description;
  }
  const price = Math.round(data.price * 100) / 100;

  try {
    const result = await pool.query(
      "INSERT INTO products (name, category_id, price, description, is_active) VALUES ($1, $2, $3, $4, false) RETURNING id",
      [data.name, data.categoryId, price, description]
    );
    return { ok: true, id: result.rows[0].id };
  } catch (error: any) {
    if (error.code === "23503") {
      return fail(400, "Category not found");
    }
    throw error;
  }
}

// ---------- Update ----------
export async function updateProduct(id: number, data: any) {
  if (data.categoryId !== undefined && (await isLeafCategory(data.categoryId)) === false) {
    return fail(400, "Choose a category like Tops or Shoes, not a group");
  }

  // Making it Active? It must have at least one variant
  if (data.isActive === true) {
    const count = await pool.query("SELECT COUNT(*) AS n FROM product_variants WHERE product_id = $1", [id]);
    if (Number(count.rows[0].n) === 0) {
      return fail(400, "Add at least one variant before making this product active");
    }
  }

  const sets: string[] = [];
  const params: any[] = [];

  function add(column: string, value: any) {
    params.push(value);
    sets.push(column + " = $" + params.length);
  }

  if (data.name !== undefined) {
    add("name", data.name);
  }
  if (data.categoryId !== undefined) {
    add("category_id", data.categoryId);
  }
  if (data.price !== undefined) {
    add("price", Math.round(data.price * 100) / 100);
  }
  if (data.description !== undefined) {
    if (data.description === "") {
      add("description", null);
    } else {
      add("description", data.description);
    }
  }
  if (data.isActive !== undefined) {
    add("is_active", data.isActive);
  }
  sets.push("updated_at = NOW()");

  params.push(id);
  try {
    const result = await pool.query(
      "UPDATE products SET " + sets.join(", ") + " WHERE id = $" + params.length + " RETURNING id",
      params
    );
    if (result.rows.length === 0) {
      return fail(404, "Product not found");
    }
    return { ok: true };
  } catch (error: any) {
    if (error.code === "23503") {
      return fail(400, "Category not found");
    }
    throw error;
  }
}

// ---------- Variants ----------
export async function addVariant(productId: number, data: { color: string; size: string; sku: string; stock: number }) {
  const product = await pool.query("SELECT id FROM products WHERE id = $1", [productId]);
  if (product.rows.length === 0) {
    return fail(404, "Product not found");
  }

  // Same color + size twice makes no sense
  const duplicate = await pool.query(
    "SELECT id FROM product_variants WHERE product_id = $1 AND LOWER(color) = LOWER($2) AND LOWER(size) = LOWER($3)",
    [productId, data.color, data.size]
  );
  if (duplicate.rows.length > 0) {
    return fail(409, "This product already has " + data.color + " / " + data.size);
  }

  const sku = data.sku.toUpperCase();
  try {
    const result = await pool.query(
      "INSERT INTO product_variants (product_id, color, size, sku, stock) VALUES ($1, $2, $3, $4, $5) RETURNING id",
      [productId, data.color, data.size, sku, data.stock]
    );
    await pool.query("UPDATE products SET updated_at = NOW() WHERE id = $1", [productId]);
    return { ok: true, id: result.rows[0].id };
  } catch (error: any) {
    if (error.code === "23505") {
      return fail(409, "SKU " + sku + " is already used by another variant");
    }
    throw error;
  }
}

export async function updateVariant(productId: number, variantId: number, data: { sku?: string; stock?: number }) {
  const sets: string[] = [];
  const params: any[] = [];
  if (data.sku !== undefined) {
    params.push(data.sku.toUpperCase());
    sets.push("sku = $" + params.length);
  }
  if (data.stock !== undefined) {
    params.push(data.stock);
    sets.push("stock = $" + params.length);
  }
  params.push(variantId);
  const variantParam = params.length;
  params.push(productId);
  const productParam = params.length;

  try {
    const result = await pool.query(
      "UPDATE product_variants SET " + sets.join(", ") + " WHERE id = $" + variantParam + " AND product_id = $" + productParam + " RETURNING id",
      params
    );
    if (result.rows.length === 0) {
      return fail(404, "Variant not found");
    }
    return { ok: true };
  } catch (error: any) {
    if (error.code === "23505") {
      return fail(409, "That SKU is already used by another variant");
    }
    throw error;
  }
}

export async function deleteVariant(productId: number, variantId: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Remove it from shoppers' carts first
    await client.query("DELETE FROM cart_items WHERE variant_id = $1", [variantId]);
    const result = await client.query(
      "DELETE FROM product_variants WHERE id = $1 AND product_id = $2 RETURNING id",
      [variantId, productId]
    );
    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return fail(404, "Variant not found");
    }
    await client.query("COMMIT");
    return { ok: true };
  } catch (error: any) {
    await client.query("ROLLBACK");
    if (error.code === "23503") {
      // order_items still points to it → order history must stay correct
      return fail(409, "This variant is in past orders, so it can't be deleted. Set its stock to 0 instead.");
    }
    throw error;
  } finally {
    client.release();
  }
}

// ---------- Images ----------
// Keep products.image_url = the first photo (used by older shop code)
async function syncMainImage(productId: number) {
  await pool.query(
    `UPDATE products SET image_url = COALESCE(
       (SELECT image_path FROM product_images WHERE product_id = $1 ORDER BY sort_order, id LIMIT 1),
       image_url), updated_at = NOW()
     WHERE id = $1`,
    [productId]
  );
}

export async function addImage(productId: number, color: string, fileName: string) {
  const imagePath = PRODUCT_IMAGE_URL_PREFIX + fileName;

  // Photos belong to a color the product actually sells
  const colorCheck = await pool.query(
    "SELECT 1 FROM product_variants WHERE product_id = $1 AND LOWER(color) = LOWER($2) LIMIT 1",
    [productId, color]
  );
  if (colorCheck.rows.length === 0) {
    deleteProductImageFile(imagePath);
    return fail(400, "Add a variant in " + color + " first, then upload its photos");
  }

  const next = await pool.query(
    "SELECT COALESCE(MAX(sort_order) + 1, 0) AS next FROM product_images WHERE product_id = $1 AND LOWER(color) = LOWER($2)",
    [productId, color]
  );
  const result = await pool.query(
    "INSERT INTO product_images (product_id, color, image_path, sort_order) VALUES ($1, $2, $3, $4) RETURNING id",
    [productId, color, imagePath, next.rows[0].next]
  );
  await syncMainImage(productId);
  return { ok: true, id: result.rows[0].id, path: imagePath };
}

export async function deleteImage(productId: number, imageId: number) {
  const result = await pool.query(
    "DELETE FROM product_images WHERE id = $1 AND product_id = $2 RETURNING image_path",
    [imageId, productId]
  );
  if (result.rows.length === 0) {
    return fail(404, "Image not found");
  }
  deleteProductImageFile(result.rows[0].image_path);
  await syncMainImage(productId);
  return { ok: true };
}

// Move one photo to the front of its color
export async function makeImageFirst(productId: number, imageId: number) {
  const image = await pool.query(
    "SELECT color FROM product_images WHERE id = $1 AND product_id = $2",
    [imageId, productId]
  );
  if (image.rows.length === 0) {
    return fail(404, "Image not found");
  }
  const color = image.rows[0].color;
  await pool.query(
    "UPDATE product_images SET sort_order = sort_order + 1 WHERE product_id = $1 AND color = $2",
    [productId, color]
  );
  await pool.query("UPDATE product_images SET sort_order = 0 WHERE id = $1", [imageId]);
  await syncMainImage(productId);
  return { ok: true };
}