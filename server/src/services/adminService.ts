import pool from "../db";
import { bumpVersion } from "./storeConfigService";
import { SORT_STRATEGIES } from "../config/productConfig";

// Build "SET a = $1, b = $2" only from allowed fields
function buildUpdate(data: any, allowedFields: string[], params: any[]) {
  const parts: string[] = [];
  for (let i = 0; i < allowedFields.length; i++) {
    const field = allowedFields[i];
    if (data[field] !== undefined) {
      params.push(data[field]);
      parts.push(field + " = $" + params.length);
    }
  }
  return parts.join(", ");
}

// ---------- Products ----------
export async function updateProduct(id: number, data: any) {
  const params: any[] = [];
  const setClause = buildUpdate(data, ["name", "price", "description", "image_url"], params);

  params.push(id);
  const result = await pool.query(
    "UPDATE products SET " + setClause + " WHERE id = $" + params.length +
    " RETURNING id, name, price, description, image_url",
    params
  );

  if (result.rows.length === 0) {
    return null;
  }

  await bumpVersion("catalog_version");   // → all product lists refresh
  return result.rows[0];
}

// ---------- Page size ----------
export async function setPageSize(value: number) {
  await pool.query(
    "UPDATE store_settings SET value = $1, updated_at = NOW() WHERE key = 'product_page_size'",
    [String(value)]
  );
  await bumpVersion("config_version");
}

// ---------- Filters / sorts (label, on/off, order) ----------
export async function updateMenuItem(table: "filter_options" | "sort_options", id: number, data: any) {
  const params: any[] = [];
  const setClause = buildUpdate(data, ["label", "is_active", "sort_order"], params);

  params.push(id);
  const result = await pool.query(
    "UPDATE " + table + " SET " + setClause + " WHERE id = $" + params.length + " RETURNING *",
    params
  );

  if (result.rows.length === 0) {
    return null;
  }

  await bumpVersion("config_version");
  return result.rows[0];
}

// ---------- New filter ----------
export async function createFilter(data: any) {
  if (data.filter_type === "variant") {
    const column = await pool.query(
      "SELECT 1 FROM information_schema.columns WHERE table_name = 'product_variants' AND column_name = $1",
      [data.source]
    );
    if (column.rows.length === 0) {
      return { ok: false, message: "No column '" + data.source + "' in product_variants" };
    }
  } else {
    const attribute = await pool.query("SELECT id FROM attributes WHERE name = $1", [data.source]);
    if (attribute.rows.length === 0) {
      return { ok: false, message: "No attribute named '" + data.source + "'" };
    }
  }

  const result = await pool.query(
    "INSERT INTO filter_options (filter_key, label, filter_type, source, sort_order) VALUES ($1, $2, $3, $4, $5) RETURNING *",
    [data.filter_key, data.label, data.filter_type, data.source, data.sort_order]
  );

  await bumpVersion("config_version");
  return { ok: true, data: result.rows[0] };
}

// ---------- New sort ----------
export async function createSort(data: any) {
  if (SORT_STRATEGIES[data.strategy] === undefined) {
    return { ok: false, message: "Unknown strategy. Allowed: " + Object.keys(SORT_STRATEGIES).join(", ") };
  }

  const result = await pool.query(
    "INSERT INTO sort_options (sort_key, label, strategy, sort_order) VALUES ($1, $2, $3, $4) RETURNING *",
    [data.sort_key, data.label, data.strategy, data.sort_order]
  );

  await bumpVersion("config_version");
  return { ok: true, data: result.rows[0] };
}

// ---------- Emergency: clear all caches ----------
export async function clearAllCache() {
  await bumpVersion("catalog_version");
  await bumpVersion("config_version");
}