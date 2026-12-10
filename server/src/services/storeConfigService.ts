import pool from "../db";
import { cacheGet, cacheSet, redisDelete } from "../lib/redis";
import { PRODUCT_LIMITS } from "../config/productConfig";

const CONFIG_CACHE_KEY = "store_config";

export async function getStoreConfig() {
  const cached = await cacheGet(CONFIG_CACHE_KEY);
  if (cached !== null) {
    return JSON.parse(cached);
  }

  const settingsResult = await pool.query("SELECT key, value FROM store_settings");
  const settings: Record<string, string> = {};
  for (let i = 0; i < settingsResult.rows.length; i++) {
    const row = settingsResult.rows[i];
    settings[row.key] = row.value;
  }

  const sortsResult = await pool.query(
    "SELECT sort_key, label, strategy FROM sort_options WHERE is_active = TRUE ORDER BY sort_order, id"
  );

  const filtersResult = await pool.query(
    "SELECT filter_key, label, filter_type, source FROM filter_options WHERE is_active = TRUE ORDER BY sort_order, id"
  );

  const config = {
    settings: settings,
    sorts: sortsResult.rows,
    filters: filtersResult.rows
  };

  await cacheSet(CONFIG_CACHE_KEY, JSON.stringify(config), PRODUCT_LIMITS.storeConfigCacheTtl);
  return config;
}

export async function clearStoreConfigCache() {
  await redisDelete(CONFIG_CACHE_KEY);
}

export function getNumberSetting(config: any, key: string, fallback: number) {
  const raw = config.settings[key];
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (isNaN(value)) {
    return fallback;
  }
  return value;
}
// Increase a version number (config_version / catalog_version) and refresh the config cache
export async function bumpVersion(key: string) {
  await pool.query(
    "UPDATE store_settings SET value = (value::int + 1)::text, updated_at = NOW() WHERE key = $1",
    [key]
  );
  await clearStoreConfigCache();
}