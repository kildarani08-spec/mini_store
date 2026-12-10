import pool from "../db";
import { bumpVersion } from "./storeConfigService";

function valueOrNull(value: any) {
  if (value === undefined) {
    return null;
  }
  return value;
}

async function insertCategories(client: any, promotionId: number, categoryIds: number[], rule: string) {
  for (let i = 0; i < categoryIds.length; i++) {
    await client.query(
      "INSERT INTO promotion_categories (promotion_id, category_id, rule) VALUES ($1, $2, $3)",
      [promotionId, categoryIds[i], rule]
    );
  }
}

const LIST_SQL =
  "SELECT p.*, COALESCE(json_agg(json_build_object('categoryId', pc.category_id, 'rule', pc.rule))" +
  " FILTER (WHERE pc.category_id IS NOT NULL), '[]') AS categories" +
  " FROM promotions p LEFT JOIN promotion_categories pc ON pc.promotion_id = p.id";

export async function listPromos() {
  const result = await pool.query(LIST_SQL + " GROUP BY p.id ORDER BY p.id DESC");
  return result.rows;
}

async function getPromo(id: number) {
  const result = await pool.query(LIST_SQL + " WHERE p.id = $1 GROUP BY p.id", [id]);
  if (result.rows.length === 0) {
    return null;
  }
  return result.rows[0];
}

export async function createPromo(data: any) {
  const client = await pool.connect();
  let promoId = 0;
  try {
    await client.query("BEGIN");
    const result = await client.query(
      "INSERT INTO promotions (name, trigger_type, code, discount_type, discount_value, max_discount," +
      " bundle_quantity, bundle_price, min_order_amount, combinable, priority, first_order_only, logged_in_only," +
      " starts_at, ends_at, usage_limit, per_customer_limit)" +
      " VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13," +
      " COALESCE($14::timestamp, NOW()), $15, $16, $17) RETURNING id",
      [
        data.name, data.triggerType, valueOrNull(data.code), data.discountType,
        valueOrNull(data.discountValue), valueOrNull(data.maxDiscount),
        valueOrNull(data.bundleQuantity), valueOrNull(data.bundlePrice),
        data.minOrderAmount, data.combinable, data.priority, data.firstOrderOnly, data.loggedInOnly,
        valueOrNull(data.startsAt), valueOrNull(data.endsAt),
        valueOrNull(data.usageLimit), valueOrNull(data.perCustomerLimit)
      ]
    );
    promoId = result.rows[0].id;
    await insertCategories(client, promoId, data.includeCategoryIds, "INCLUDE");
    await insertCategories(client, promoId, data.excludeCategoryIds, "EXCLUDE");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return getPromo(promoId);
}

// Editable fields (type / value / code are NOT editable — create a new promo instead)
const UPDATABLE = [
  ["name", "name"],
  ["maxDiscount", "max_discount"],
  ["minOrderAmount", "min_order_amount"],
  ["combinable", "combinable"],
  ["priority", "priority"],
  ["firstOrderOnly", "first_order_only"],
  ["loggedInOnly", "logged_in_only"],
  ["endsAt", "ends_at"],
  ["usageLimit", "usage_limit"],
  ["perCustomerLimit", "per_customer_limit"],
  ["isActive", "is_active"]
];

export async function updatePromo(id: number, data: any) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const exists = await client.query("SELECT id FROM promotions WHERE id = $1 FOR UPDATE", [id]);
    if (exists.rows.length === 0) {
      await client.query("ROLLBACK");
      return null;
    }

    const params: any[] = [];
    const parts: string[] = [];
    for (let i = 0; i < UPDATABLE.length; i++) {
      if (data[UPDATABLE[i][0]] !== undefined) {
        params.push(data[UPDATABLE[i][0]]);
        parts.push(UPDATABLE[i][1] + " = $" + params.length);
      }
    }
    if (parts.length > 0) {
      params.push(id);
      await client.query(
        "UPDATE promotions SET " + parts.join(", ") + ", updated_at = NOW() WHERE id = $" + params.length,
        params
      );
    }

    if (data.includeCategoryIds !== undefined) {
      await client.query("DELETE FROM promotion_categories WHERE promotion_id = $1 AND rule = 'INCLUDE'", [id]);
      await insertCategories(client, id, data.includeCategoryIds, "INCLUDE");
    }
    if (data.excludeCategoryIds !== undefined) {
      await client.query("DELETE FROM promotion_categories WHERE promotion_id = $1 AND rule = 'EXCLUDE'", [id]);
      await insertCategories(client, id, data.excludeCategoryIds, "EXCLUDE");
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return getPromo(id);
}

export async function listRedemptions(promoId: number) {
  const result = await pool.query(
    "SELECT r.discount_amount, r.created_at, o.order_number, o.status," +
    " COALESCE(u.email, r.guest_email) AS customer_email" +
    " FROM promotion_redemptions r" +
    " JOIN orders o ON o.id = r.order_id" +
    " LEFT JOIN users u ON u.id = r.user_id" +
    " WHERE r.promotion_id = $1 ORDER BY r.id DESC",
    [promoId]
  );
  return result.rows;
}

async function setSetting(key: string, value: string) {
  await pool.query("UPDATE store_settings SET value = $1, updated_at = NOW() WHERE key = $2", [value, key]);
  await bumpVersion("config_version");
}

// Kill switch for ALL promos
export async function setPromosEnabled(enabled: boolean) {
  let value = "false";
  if (enabled === true) {
    value = "true";
  }
  await setSetting("promos_enabled", value);
}

export async function setShippingFee(value: number) {
  await setSetting("shipping_fee", String(value));
}