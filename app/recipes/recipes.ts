import { RECIPE_UNITS, type RecipeUnit } from "../../db/recipe-units";
import { readNumber } from "../rooms/readings";

// Nutrient recipes (T23). Plain functions, safe for client components.

export type Product = { product: string; perGallon: number; unit: RecipeUnit };
export type Recipe = {
  id: string;
  name: string;
  /** In the order they're mixed. */
  products: Product[];
  isHidden: boolean;
  /** An older version, from before an edit. */
  isReplaced: boolean;
  /** The version it was edited from. */
  replacesRecipeId: string | null;
};

export const MAX_PRODUCTS = 20;
/** The same limit as the check on `recipe_products`. */
const MAX_PER_GALLON = 1000;

/** What the recipe form sends: one name, amount and unit per row. Rows left empty are skipped. */
export function readRecipe(
  name: string,
  rows: { products: string[]; amounts: string[]; units: string[] },
): { name: string; products: Product[]; error?: undefined } | { error: string } {
  if (!name.trim()) return { error: "Recipe name is required." };
  const products: Product[] = [];
  for (const [i, typed] of rows.products.entries()) {
    const product = typed.trim();
    const amount = rows.amounts[i] ?? "";
    if (!product && !amount.trim()) continue;
    if (!product) return { error: `Product ${i + 1} needs a name.` };
    const read = readNumber(amount, product, 0.01, MAX_PER_GALLON, "", 2);
    if (read.error !== undefined) return { error: read.error };
    if (read.value === null) return { error: `Type how much ${product} goes in a gallon.` };
    const unit = RECIPE_UNITS.find((u) => u === rows.units[i]);
    if (!unit) return { error: `Pick g or ml for ${product}.` };
    products.push({ product, perGallon: read.value, unit });
  }
  if (products.length === 0) return { error: "Add at least one product." };
  if (products.length > MAX_PRODUCTS) return { error: `A recipe can have up to ${MAX_PRODUCTS} products.` };
  return { name: name.trim(), products };
}

/** To tell if an edit changes anything. */
export const recipeValues = ({ name, products }: { name: string; products: Product[] }) =>
  JSON.stringify([name, products.map((p) => [p.product, p.perGallon, p.unit])]);

export const perGallonText = ({ perGallon, unit }: Product) => `${perGallon} ${unit} per gallon`;

/** How much goes in for a number of gallons, e.g. "160 g": to 1 decimal, as close as a scale or cylinder gets. */
export function amountText({ perGallon, unit }: Product, gallons: number): string {
  const amount = perGallon * gallons;
  // A little in a small top-up still shows, instead of 0.
  const rounded = amount < 1 ? Math.round(amount * 100) / 100 : Math.round(amount * 10) / 10;
  return `${rounded.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${unit}`;
}
