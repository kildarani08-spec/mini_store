import pool from "../db";

function fail(status: number, message: string) {
  return { ok: false, status: status, message: message };
}

const THUMB_SQL =
  "(SELECT i.image_path FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order, i.id LIMIT 1) AS thumbnail";

// All categories (groups too): "Footwear" collection = Shoes + Slippers
export async function listAllCategories() {
  const result = await pool.query(
    "SELECT c.id, c.name, parent.name AS parent_name FROM categories c" +
    " LEFT JOIN categories parent ON parent.id = c.parent_id ORDER BY parent.name NULLS FIRST, c.name"
  );
  return result.rows;
}

export async function listCollections() {
  const result = await pool.query(
    "SELECT c.id, c.slug, c.title, c.rule_type, c.category_id, c.newest_limit, c.is_active, c.show_in_menu, c.menu_position," +
    " cat.name AS category_name," +
    " (SELECT COUNT(*) FROM collection_products cp WHERE cp.collection_id = c.id) AS manual_count" +
    " FROM collections c LEFT JOIN categories cat ON cat.id = c.category_id ORDER BY c.id"
  );
  return result.rows;
}

// One collection + the products the shop would show (hidden ones included, marked)
export async function getCollection(id: number) {
  const result = await pool.query("SELECT * FROM collections WHERE id = $1", [id]);
  if (result.rows.length === 0) {
    return null;
  }
  const collection = result.rows[0];

  let products: any[] = [];
  if (collection.rule_type === "MANUAL") {
    const rows = await pool.query(
      "SELECT p.id, p.name, p.price, p.is_active, cp.position, " + THUMB_SQL +
      " FROM collection_products cp JOIN products p ON p.id = cp.product_id" +
      " WHERE cp.collection_id = $1 ORDER BY cp.position, p.id",
      [id]
    );
    products = rows.rows;
  } else if (collection.rule_type === "CATEGORY") {
    const rows = await pool.query(
      "SELECT p.id, p.name, p.price, p.is_active, " + THUMB_SQL +
      " FROM products p JOIN categories c ON c.id = p.category_id" +
      " WHERE (c.id = $1 OR c.parent_id = $1) ORDER BY p.id",
      [collection.category_id]
    );
    products = rows.rows;
  } else {
    const rows = await pool.query(
      "SELECT p.id, p.name, p.price, p.is_active, " + THUMB_SQL +
      " FROM products p WHERE p.is_active = TRUE ORDER BY p.id DESC LIMIT $1",
      [collection.newest_limit]
    );
    products = rows.rows;
  }

  collection.products = products;
  return collection;
}

export async function createCollection(data: any) {
  // "menu" is used by the shop route /collections/menu
  if (data.slug === "menu") {
    return fail(400, "This link name is reserved");
  }
  try {
    const result = await pool.query(
      "INSERT INTO collections (slug, title, description, rule_type, category_id, newest_limit, is_active, show_in_menu, menu_position)" +
      " VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id",
      [data.slug, data.title, data.description, data.ruleType, data.categoryId, data.newestLimit, data.isActive, data.showInMenu, data.menuPosition]
    );
    return { ok: true, id: result.rows[0].id };
  } catch (error: any) {
    if (error.code === "23505") {
      return fail(409, "The link /collections/" + data.slug + " is already used");
    }
    if (error.code === "23503") {
      return fail(400, "Category not found");
    }
    throw error;
  }
}

const COLUMNS: Record<string, string> = {
  title: "title",
  description: "description",
  ruleType: "rule_type",
  categoryId: "category_id",
  newestLimit: "newest_limit",
  isActive: "is_active",
  showInMenu: "show_in_menu",
  menuPosition: "menu_position"
};

export async function updateCollection(id: number, data: any) {
  const sets: string[] = [];
  const params: any[] = [];
  const keys = Object.keys(data);
  for (let i = 0; i < keys.length; i++) {
    const column = COLUMNS[keys[i]];
    if (column !== undefined) {
      params.push(data[keys[i]]);
      sets.push(column + " = $" + params.length);
    }
  }
  if (sets.length === 0) {
    return fail(400, "Nothing to update");
  }
  params.push(id);
  try {
    const result = await pool.query(
      "UPDATE collections SET " + sets.join(", ") + " WHERE id = $" + params.length + " RETURNING id",
      params
    );
    if (result.rows.length === 0) {
      return fail(404, "Collection not found");
    }
    return { ok: true };
  } catch (error: any) {
    if (error.code === "23503") {
      return fail(400, "Category not found");
    }
    throw error;
  }
}

export async function deleteCollection(id: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM collection_products WHERE collection_id = $1", [id]);
    const result = await client.query("DELETE FROM collections WHERE id = $1 RETURNING id", [id]);
    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return fail(404, "Collection not found");
    }
    await client.query("COMMIT");
    return { ok: true };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Only hand-picked (MANUAL) collections have a product list to edit
async function requireManual(id: number) {
  const result = await pool.query("SELECT rule_type FROM collections WHERE id = $1", [id]);
  if (result.rows.length === 0) {
    return fail(404, "Collection not found");
  }
  if (result.rows[0].rule_type !== "MANUAL") {
    return fail(409, "Products are added automatically in this collection");
  }
  return null;
}

export async function addProduct(id: number, productId: number) {
  const problem = await requireManual(id);
  if (problem !== null) {
    return problem;
  }
  const existing = await pool.query(
    "SELECT 1 FROM collection_products WHERE collection_id = $1 AND product_id = $2",
    [id, productId]
  );
  if (existing.rows.length > 0) {
    return fail(409, "This product is already in the collection");
  }
  try {
    await pool.query(
      "INSERT INTO collection_products (collection_id, product_id, position)" +
      " VALUES ($1, $2, (SELECT COALESCE(MAX(position), 0) + 1 FROM collection_products WHERE collection_id = $1))",
      [id, productId]
    );
    return { ok: true };
  } catch (error: any) {
    if (error.code === "23503") {
      return fail(404, "Product not found");
    }
    throw error;
  }
}

export async function removeProduct(id: number, productId: number) {
  const result = await pool.query(
    "DELETE FROM collection_products WHERE collection_id = $1 AND product_id = $2 RETURNING product_id",
    [id, productId]
  );
  if (result.rows.length === 0) {
    return fail(404, "Product is not in this collection");
  }
  return { ok: true };
}

// New order: [7, 3, 5] → positions 1, 2, 3 (all in one transaction)
export async function reorderProducts(id: number, productIds: number[]) {
  const problem = await requireManual(id);
  if (problem !== null) {
    return problem;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (let i = 0; i < productIds.length; i++) {
      await client.query(
        "UPDATE collection_products SET position = $1 WHERE collection_id = $2 AND product_id = $3",
        [i + 1, id, productIds[i]]
      );
    }
    await client.query("COMMIT");
    return { ok: true };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}