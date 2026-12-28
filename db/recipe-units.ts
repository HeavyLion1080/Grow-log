// Plain constants, safe to import from client components (no Drizzle imports).

/** How a product is measured, per gallon (T23): dry by weight, liquid or concentrate by volume. */
export const RECIPE_UNITS = ["g", "ml"] as const;
export type RecipeUnit = (typeof RECIPE_UNITS)[number];

/** `fill`: emptied and filled new. `top_up`: water or mix added to what's in it. */
export const FILL_KINDS = ["fill", "top_up"] as const;
export type FillKind = (typeof FILL_KINDS)[number];

export const PH_ADJUSTERS = ["up", "down"] as const;
