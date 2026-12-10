import { readNumberEnv } from "../lib/env";

export const PROMO_SETTINGS = {
  timeoutMs: readNumberEnv("PROMO_TIMEOUT_MS", 800)
};

export type SortStrategy = {
  orderBy: string;
  cursorType: "id" | "price";
  direction: "asc" | "desc";
};

// Building blocks (developer-controlled). Admin picks which to use in sort_options.
export const SORT_STRATEGIES: Record<string, SortStrategy> = {
  id_asc:     { orderBy: "p.id ASC",                cursorType: "id",    direction: "asc" },
  id_desc:    { orderBy: "p.id DESC",               cursorType: "id",    direction: "desc" },
  price_asc:  { orderBy: "p.price ASC, p.id ASC",   cursorType: "price", direction: "asc" },
  price_desc: { orderBy: "p.price DESC, p.id DESC", cursorType: "price", direction: "desc" }
};

// Developer-controlled settings (not editable by admin)
export const PRODUCT_LIMITS = {
  maxLimit: readNumberEnv("PRODUCT_MAX_LIMIT", 50),
  listCacheTtl: readNumberEnv("PRODUCT_LIST_CACHE_TTL", 300),
  detailCacheTtl: readNumberEnv("PRODUCT_DETAIL_CACHE_TTL", 1800),
  storeConfigCacheTtl: readNumberEnv("STORE_CONFIG_CACHE_TTL", 300),
  pageSizeMin: 1,
  pageSizeMax: 48,
  defaultPageSize: 4
};