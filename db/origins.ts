// Plain constants, safe to import from client components (no Drizzle imports).
export const ORIGINS = ["seed", "clone"] as const;
export type Origin = (typeof ORIGINS)[number];

export const ORIGIN_LABELS: Record<Origin, string> = { seed: "Seed", clone: "Clone" };

export function isOrigin(value: unknown): value is Origin {
  return ORIGINS.some((origin) => origin === value);
}
