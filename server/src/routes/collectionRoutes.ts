import express from "express";
import pool from "../db";
import { getStoreConfig } from "../services/storeConfigService";
import { readFilters, addFilterConditions, splitList } from "../lib/filterSql";

const router = express.Router();

const SLUG = /^[a-z0-9-]{1,60}$/;
const SAFE_COLUMN_NAME = /^[a-z_][a-z0-9_]*$/;
const PRODUCT_COLUMNS = "p.id, p.name, p.price, p.image_url, p.category_id";
const SIZE_ORDER = ["xs", "s", "m", "l", "xl", "xxl", "uk 3", "uk 4", "uk 5", "uk 6", "uk 7", "uk 8", "uk 9", "uk 10", "uk 11"];

// Shop menu: only live collections the admin put in the menu
router.get("/menu", async function (req, res) {
  try {
    const result = await pool.query(
      "SELECT slug, title FROM collections" +
      " WHERE is_active = TRUE AND show_in_menu = TRUE ORDER BY menu_position, id"
    );
    res.json({ links: result.rows });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
});

// Find a live collection by slug (null = not found)
async function findCollection(slug: string) {
  const result = await pool.query(
    "SELECT id, slug, title, description, rule_type, category_id, newest_limit" +
    " FROM collections WHERE slug = $1 AND is_active = TRUE",
    [slug]
  );
  if (result.rows.length === 0) {
    return null;
  }
  return result.rows[0];
}

// Which products belong to this collection → one SQL condition (+ its "Featured" order)
function collectionCondition(collection: any, params: any[]) {
  if (collection.rule_type === "MANUAL") {
    params.push(collection.id);
    const index = params.length;
    return {
      condition: "p.id IN (SELECT product_id FROM collection_products WHERE collection_id = $" + index + ")",
      featured: "(SELECT cp.position FROM collection_products cp WHERE cp.collection_id = $" + index + " AND cp.product_id = p.id), p.id"
    };
  }
  if (collection.rule_type === "CATEGORY") {
    params.push(collection.category_id);
    const index = params.length;
    return {
      condition: "(p.category_id = $" + index + " OR p.category_id IN (SELECT id FROM categories WHERE parent_id = $" + index + "))",
      featured: "p.id"
    };
  }
  params.push(collection.newest_limit);
  return {
    condition: "p.id IN (SELECT id FROM products WHERE is_active = TRUE ORDER BY id DESC LIMIT $" + params.length + ")",
    featured: "p.id DESC"
  };
}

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

// GET /collections/:slug/facets → filter options that exist in this collection, with counts
router.get("/:slug/facets", async function (req, res) {
  if (SLUG.test(req.params.slug) === false) {
    res.status(400).json({ message: "Invalid collection" });
    return;
  }
  try {
    const collection = await findCollection(req.params.slug);
    if (collection === null) {
      res.status(404).json({ message: "Collection not found" });
      return;
    }
    const config = await getStoreConfig();
    const facets: any[] = [];

    for (let i = 0; i < config.filters.length; i++) {
      const filter = config.filters[i];
      const params: any[] = [];
      const base = collectionCondition(collection, params);
      let sql = "";

      if (filter.filter_type === "variant") {
        if (SAFE_COLUMN_NAME.test(filter.source) === false) {
          continue;
        }
        const column = 'v."' + filter.source + '"';
        sql =
          "SELECT LOWER(" + column + ") AS value, MIN(" + column + ") AS label, COUNT(DISTINCT p.id) AS count" +
          " FROM products p JOIN product_variants v ON v.product_id = p.id AND v.stock > 0" +
          " WHERE p.is_active = TRUE AND " + base.condition +
          " GROUP BY LOWER(" + column + ")";
      } else {
        params.push(filter.source);
        sql =
          "SELECT LOWER(av.value) AS value, MIN(av.value) AS label, COUNT(DISTINCT p.id) AS count" +
          " FROM products p" +
          " JOIN product_attribute_values pav ON pav.product_id = p.id" +
          " JOIN attribute_values av ON av.id = pav.attribute_value_id" +
          " JOIN attributes a ON a.id = av.attribute_id" +
          " WHERE p.is_active = TRUE AND a.name = $" + params.length + " AND " + base.condition +
          " GROUP BY LOWER(av.value)";
      }

      const result = await pool.query(sql, params);
      if (result.rows.length === 0) {
        continue;                                  // nothing to choose → hide this filter
      }
      const options: any[] = [];
      for (let r = 0; r < result.rows.length; r++) {
        options.push({ value: result.rows[r].value, label: result.rows[r].label, count: Number(result.rows[r].count) });
      }
      facets.push({ key: filter.filter_key, label: filter.label, options: sortOptions(options) });
    }

    // Price range of this collection
    const priceParams: any[] = [];
    const priceBase = collectionCondition(collection, priceParams);
    const priceResult = await pool.query(
      "SELECT MIN(p.price) AS min, MAX(p.price) AS max FROM products p WHERE p.is_active = TRUE AND " + priceBase.condition,
      priceParams
    );
    let price = null;
    if (priceResult.rows[0].min !== null) {
      price = { min: Math.floor(Number(priceResult.rows[0].min)), max: Math.ceil(Number(priceResult.rows[0].max)) };
    }

    res.json({ facets: facets, price: price });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
});

// GET /collections/:slug?color=black,white&size=m&minPrice=500&maxPrice=1500&sort=price_asc
router.get("/:slug", async function (req, res) {
  const slug = req.params.slug;
  if (SLUG.test(slug) === false) {
    res.status(400).json({ message: "Invalid collection" });
    return;
  }

  try {
    const collection = await findCollection(slug);
    if (collection === null) {
      res.status(404).json({ message: "Collection not found" });
      return;
    }

    const config = await getStoreConfig();
    const filters = readFilters(req.query, config.filters);

    const params: any[] = [];
    const conditions: string[] = ["p.is_active = TRUE"];
    const base = collectionCondition(collection, params);
    conditions.push(base.condition);
    addFilterConditions(filters, conditions, params);

    // Sort: only these 4 are allowed
    let orderBy = base.featured;
    if (req.query.sort === "price_asc") {
      orderBy = "p.price ASC, p.id";
    } else if (req.query.sort === "price_desc") {
      orderBy = "p.price DESC, p.id";
    } else if (req.query.sort === "newest") {
      orderBy = "p.id DESC";
    }

    // Colour filter on → show that colour's photo (fallback: main photo)
    let columns = PRODUCT_COLUMNS;
    const colors = splitList(req.query.color);
    if (colors !== null) {
      params.push(colors);
      columns =
        "p.id, p.name, p.price, p.category_id," +
        " COALESCE((SELECT i.image_path FROM product_images i" +
        " WHERE i.product_id = p.id AND LOWER(i.color) = ANY($" + params.length + ")" +
        " ORDER BY i.sort_order, i.id LIMIT 1), p.image_url) AS image_url";
    }

    const productResult = await pool.query(
      "SELECT " + columns + " FROM products p WHERE " + conditions.join(" AND ") + " ORDER BY " + orderBy,
      params
    );

    res.json({
      collection: { slug: collection.slug, title: collection.title, description: collection.description },
      products: productResult.rows
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
});

export default router;