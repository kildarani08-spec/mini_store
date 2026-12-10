import { Request, Response } from "express";
import { listProductsSchema, cursorSchema, productIdSchema } from "../validators/productSchemas";
import { listProducts, getProductById } from "../services/productService";
import { getStoreConfig, getNumberSetting } from "../services/storeConfigService";
import { cacheGet, cacheSet } from "../lib/redis";
import { PRODUCT_LIMITS } from "../config/productConfig";
import { getProductCacheVersion } from "../lib/productCache";

const SAFE_COLUMN_NAME = /^[a-z_][a-z0-9_]*$/;

// "Black, Blue" → ["black", "blue"]
function splitList(text: string | undefined) {
  if (text === undefined) {
    return null;
  }
  const parts = text.split(",");
  const result: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const item = parts[i].trim().toLowerCase();
    if (item !== "") {
      result.push(item);
    }
  }
  if (result.length === 0) {
    return null;
  }
  return result;
}

export async function getProducts(req: Request, res: Response) {
  // 1. Basic validation
  const parsed = listProductsSchema.safeParse(req.query);
  if (parsed.success === false) {
    res.status(400).json({ message: "Invalid query", errors: parsed.error.issues });
    return;
  }
  const query = parsed.data;

  if (query.minPrice !== undefined && query.maxPrice !== undefined) {
    if (query.minPrice > query.maxPrice) {
      res.status(400).json({ message: "minPrice cannot be greater than maxPrice" });
      return;
    }
  }

  try {
    // 2. Admin config from DB (cached)
    const config = await getStoreConfig();

    // 3. Sort: must be active in the DB
    let sortKey = query.sort;
    if (sortKey === undefined) {
      sortKey = config.sorts[0].sort_key;
    }
    let strategy = null;
    for (let i = 0; i < config.sorts.length; i++) {
      if (config.sorts[i].sort_key === sortKey) {
        strategy = config.sorts[i].strategy;
      }
    }
    if (strategy === null) {
      res.status(400).json({ message: "Invalid sort option" });
      return;
    }

    // 4. Limit
    // Page size: admin (DB), kept inside safe bounds
    let pageSize = getNumberSetting(config, "product_page_size", PRODUCT_LIMITS.defaultPageSize);
    if (pageSize < PRODUCT_LIMITS.pageSizeMin || pageSize > PRODUCT_LIMITS.pageSizeMax) {
      pageSize = PRODUCT_LIMITS.defaultPageSize;
    }

    // Max limit: developers (.env)
    const maxLimit = PRODUCT_LIMITS.maxLimit;

    let limit = pageSize;
    if (query.limit !== undefined) {
      limit = query.limit;
    }
    if (limit > maxLimit) {
      res.status(400).json({ message: "limit cannot be more than " + maxLimit });
      return;
    }

    // 5. Cursor
    let cursor = null;
    if (query.cursor !== undefined) {
      try {
        const json = Buffer.from(query.cursor, "base64url").toString("utf8");
        const cursorParsed = cursorSchema.safeParse(JSON.parse(json));
        if (cursorParsed.success === false) {
          res.status(400).json({ message: "Invalid cursor" });
          return;
        }
        cursor = cursorParsed.data;
      } catch (error) {
        res.status(400).json({ message: "Invalid cursor" });
        return;
      }
    }

    // 6. Filters: only the ones active in the DB
    const variantFilters: { column: string; values: string[] }[] = [];
    const attributes: { name: string; values: string[] }[] = [];

    for (let i = 0; i < config.filters.length; i++) {
      const filter = config.filters[i];
      const rawValue = req.query[filter.filter_key];

      if (typeof rawValue === "string") {
        const values = splitList(rawValue);
        if (values !== null) {
          if (filter.filter_type === "variant") {
            if (SAFE_COLUMN_NAME.test(filter.source)) {
              variantFilters.push({ column: 'v."' + filter.source + '"', values: values });
            }
          } else {
            attributes.push({ name: filter.source, values: values });
          }
        }
      }
    }

    const filters = {
      categoryId: query.category,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      variantFilters: variantFilters,
      attributes: attributes
    };

    // 7. Cache key: product version (admin product saves) + catalog + config versions
    const productVersion = await getProductCacheVersion();
    const configVersion = config.settings["config_version"];
    const catalogVersion = config.settings["catalog_version"];
    const cacheKey = "products:p" + productVersion + ":c" + catalogVersion + ":v" + configVersion + ":" + JSON.stringify({
      filters: filters,
      sort: sortKey,
      limit: limit,
      cursor: query.cursor
    });

    const cached = await cacheGet(cacheKey);
    if (cached !== null) {
      res.setHeader("X-Cache", "HIT");
      res.json(JSON.parse(cached));
      return;
    }

    // 8. DB (TTL from .env, developer-controlled)
    const data = await listProducts(filters, strategy, limit, cursor);
    await cacheSet(cacheKey, JSON.stringify(data), PRODUCT_LIMITS.listCacheTtl);
    res.setHeader("X-Cache", "MISS");
    res.json(data);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}

export async function getProductDetail(req: Request, res: Response) {
  // 1. Validate id
  const parsed = productIdSchema.safeParse(req.params.id);
  if (parsed.success === false) {
    res.status(400).json({ message: "Invalid product id" });
    return;
  }
  const id = parsed.data;

  try {
    // 2. Cache key: THIS product's id + versions (each product has its own copy)
    const config = await getStoreConfig();
    const catalogVersion = config.settings["catalog_version"];
    const productVersion = await getProductCacheVersion();
    const cacheKey = "product:" + id + ":p" + productVersion + ":c" + catalogVersion;

    const cached = await cacheGet(cacheKey);
    if (cached !== null) {
      res.setHeader("X-Cache", "HIT");
      res.json(JSON.parse(cached));
      return;
    }

    // 3. DB
    const product = await getProductById(id);
    if (product === null) {
      res.status(404).json({ message: "Product not found" });
      return;
    }

    await cacheSet(cacheKey, JSON.stringify(product), PRODUCT_LIMITS.listCacheTtl);
    res.setHeader("X-Cache", "MISS");
    res.json(product);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}