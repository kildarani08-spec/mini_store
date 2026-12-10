import { createClient } from "redis";


let client: any = null;
let isReady = false;

export async function connectRedis() {
  if (!process.env.REDIS_URL) {
    console.log("Redis not configured - caching disabled");
    return;
  }

  client = createClient({ url: process.env.REDIS_URL });

  client.on("ready", function () {
    isReady = true;
    console.log("Redis connected");
  });

  client.on("error", function (error: any) {
    isReady = false;
    console.log("Redis error:", error.message);
  });

  try {
    await client.connect();
  } catch (error) {
    console.log("Redis connection failed - continuing without cache");
  }
}

export async function cacheGet(key: string) {
  if (isReady === false) {
    return null;
  }
  try {
    return await client.get(key);
  } catch (error) {
    return null;
  }
}

export async function cacheSet(key: string, value: string, ttlSeconds: number) {
  if (isReady === false) {
    return;
  }
  try {
    await client.set(key, value, { EX: ttlSeconds });
  } catch (error) {
    // cache failure must never break the request
  }
}
export async function redisIncrWithTTL(key: string, ttlSeconds: number) {
  if (isReady === false) {
    return null;
  }
  try {
    const count = await client.incr(key);
    if (count === 1) {
      await client.expire(key, ttlSeconds);
    }
    return count;
  } catch (error) {
    return null;
  }
}

export async function redisGetNumber(key: string) {
  if (isReady === false) {
    return 0;
  }
  try {
    const value = await client.get(key);
    if (value === null) {
      return 0;
    }
    return Number(value);
  } catch (error) {
    return 0;
  }
}

export async function redisTTL(key: string) {
  if (isReady === false) {
    return 0;
  }
  try {
    return await client.ttl(key);
  } catch (error) {
    return 0;
  }
}

export async function redisDelete(key: string) {
  if (isReady === false) {
    return;
  }
  try {
    await client.del(key);
  } catch (error) {
    // ignore
  }
}
// SET only if the key doesn't exist yet: true = first time, false = duplicate, null = Redis down
export async function redisSetIfNotExists(key: string, ttlSeconds: number) {
  if (isReady === false) {
    return null;
  }
  try {
    const result = await client.set(key, "1", { NX: true, EX: ttlSeconds });
    if (result === "OK") {
      return true;
    }
    return false;
  } catch (error) {
    return null;
  }
}