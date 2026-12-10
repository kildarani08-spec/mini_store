import { readNumberEnv } from "../lib/env";

export const ADDRESS_SETTINGS = {
  maxPerUser: readNumberEnv("ADDRESS_MAX_PER_USER", 10)
};