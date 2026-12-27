// Plain constants, safe to import from client components (no Drizzle imports).

/** How an amount of water is typed (T117). Saved as typed, so 200 ml never comes back as 199.9. */
export const WATER_UNITS = ["gal", "L", "ml"] as const;
export type WaterUnit = (typeof WATER_UNITS)[number];

/** Whether the amount is what each plant got, or all of them together. */
export const WATERED_AS = ["per_plant", "total"] as const;
export type WateredAs = (typeof WATERED_AS)[number];

/** The same limit as the check on `waterings`: 5,000 gallons in ml is over it, which nobody types. */
export const MAX_WATER_AMOUNT = 100_000;
