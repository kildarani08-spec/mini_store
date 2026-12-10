import pool from "../db";
import { getStoreConfig } from "../services/storeConfigService";

const SAFE_COLUMN_NAME = /^[a-z_][a-z0-9_]*$/;
const SIZE_ORDER = ["xs", "s", "m", "l", "xl", "xxl", "uk 3", "uk 4", "uk 5", "uk 6", "uk 7", "uk 8", "uk 9", "uk 10", "uk 11"];

// Sizes in real order (S, M, L…), everything else A–Z
function sortOptions(options: any[]) {
  options.sort(function (a, b) {
    const indexA = SIZE_ORDER.indexOf(a.value);
    const indexB = SIZE_ORDER.indexOf(b.value);
    if (indexA !== -1 && indexB !== -1) {
      return indexA - indexB;
    }
    return String(a.label).localeCompare(String(b.label));
  });
  return options;
}

// Filter options + counts for the products matching baseCondition
// e.g. baseCondition "TRUE" = all products
export async function buildFacets(baseCondition: string, baseParams: any[]) {
  const config = await getStoreConfig();
  const facets: any[] = [];

  for (let i = 0; i < config.filters.length; i++) {
    const filter = config.filters[i];
    const params = baseParams.slice();             // fresh copy for each query
    let sql = "";

    if (filter.filter_type === "variant") {
      if (SAFE_COLUMN_NAME.test(filter.source) === false) {
        continue;
      }
      const column = 'v."' + filter.source + '"';
      sql =
        "SELECT LOWER(" + column + ") AS value, MIN(" + column + ") AS label, COUNT(DISTINCT p.id) AS count" +
        " FROM products p JOIN product_variants v ON v.product_id = p.id AND v.stock > 0" +
        " WHERE p.is_active = TRUE AND " + baseCondition +
        " GROUP BY LOWER(" + column + ")";
    } else {
      params.push(filter.source);
      sql =
        "SELECT LOWER(av.value) AS value, MIN(av.value) AS label, COUNT(DISTINCT p.id) AS count" +
        " FROM products p" +
        " JOIN product_attribute_values pav ON pav.product_id = p.id" +
        " JOIN attribute_values av ON av.id = pav.attribute_value_id" +
        " JOIN attributes a ON a.id = av.attribute_id" +
        " WHERE p.is_active = TRUE AND a.name = $" + params.length + " AND " + baseCondition +
        " GROUP BY LOWER(av.value)";
    }

    const result = await pool.query(sql, params);
    if (result.rows.length === 0) {
      continue;
    }
    const options: any[] = [];
    for (let r = 0; r < result.rows.length; r++) {
      options.push({ value: result.rows[r].value, label: result.rows[r].label, count: Number(result.rows[r].count) });
    }
    facets.push({ key: filter.filter_key, label: filter.label, options: sortOptions(options) });
  }

  const priceResult = await pool.query(
    "SELECT MIN(p.price) AS min, MAX(p.price) AS max FROM products p WHERE p.is_active = TRUE AND " + baseCondition,
    baseParams
  );
  let price = null;
  if (priceResult.rows[0].min !== null) {
    price = { min: Math.floor(Number(priceResult.rows[0].min)), max: Math.ceil(Number(priceResult.rows[0].max)) };
  }
  return { facets: facets, price: price };
}