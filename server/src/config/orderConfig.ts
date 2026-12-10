import { readNumberEnv } from "../lib/env";

export const ORDER_SETTINGS = {
  expiryMinutes: readNumberEnv("ORDER_EXPIRY_MINUTES", 15),
  reconcileEveryMinutes: readNumberEnv("RECONCILE_EVERY_MINUTES", 10)
};