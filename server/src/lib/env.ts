export function readNumberEnv(name: string, fallback: number) {
  const raw = process.env[name];
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (isNaN(value)) {
    return fallback;
  }
  return value;
}