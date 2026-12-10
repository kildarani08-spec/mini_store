import pool from "../db";
import * as adminService from "./adminService";

// Admin field name → DB key
const KEYS: Record<string, string> = {
  shippingFee: "shipping_fee",
  promosEnabled: "promos_enabled",
  cartMaxQtyPerItem: "cart_max_qty_per_item",
  productPageSize: "product_page_size",
  defaultDeliveryDays: "default_delivery_days"
};

export async function getSettings() {
  const result = await pool.query("SELECT key, value FROM store_settings");
  const values: Record<string, string> = {};
  for (let i = 0; i < result.rows.length; i++) {
    values[result.rows[i].key] = result.rows[i].value;
  }

  let warehouseState = "Karnataka";
  if (process.env.WAREHOUSE_STATE !== undefined && process.env.WAREHOUSE_STATE !== "") {
    warehouseState = process.env.WAREHOUSE_STATE;
  }

  return {
    shippingFee: Number(values.shipping_fee),
    promosEnabled: values.promos_enabled === "true",
    cartMaxQtyPerItem: Number(values.cart_max_qty_per_item),
    productPageSize: Number(values.product_page_size),
    defaultDeliveryDays: values.default_delivery_days,
    warehouseState: warehouseState
  };
}

export async function updateSettings(data: any) {
  const fields = Object.keys(data);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (let i = 0; i < fields.length; i++) {
      const key = KEYS[fields[i]];
      if (key === undefined) {
        continue;
      }
      const value = String(data[fields[i]]);           // true → "true", 99 → "99"
      const updated = await client.query(
        "UPDATE store_settings SET value = $1, updated_at = NOW() WHERE key = $2",
        [value, key]
      );
      if (updated.rowCount === 0) {
        await client.query(
          "INSERT INTO store_settings (key, value, updated_at) VALUES ($1, $2, NOW())",
          [key, value]
        );
      }
    }
    // New config version → shop cache keys change → shop reads fresh values
    await client.query(
      "UPDATE store_settings SET value = (value::int + 1)::text, updated_at = NOW() WHERE key = 'config_version'"
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  await adminService.clearAllCache();                    // same as the "Clear cache" button
  return getSettings();
}