import { cacheGet, cacheSet } from "./redis";

// One Redis key holds the current "products version".
// Every product cache key includes it → changing it makes all old copies unused.
const VERSION_KEY = "products:version";
const VERSION_TTL_SECONDS = 30 * 24 * 60 * 60;   // 30 days (much longer than the list cache)

// Read the current version (Redis down → "0", the shop still works)
export async function getProductCacheVersion() {
  try {
    const value = await cacheGet(VERSION_KEY);
    if (value === null || value === undefined) {
      return "0";
    }
    return String(value);
  } catch (error) {
    return "0";
  }
}

// Admin changed a product → new version → next shop visit reads fresh data from the DB
export async function bumpProductCacheVersion() {
  try {
    await cacheSet(VERSION_KEY, String(Date.now()), VERSION_TTL_SECONDS);
  } catch (error) {
    // Never fail the admin save because of the cache; old copies expire by TTL anyway
    console.log("Could not bump product cache version");
  }
}