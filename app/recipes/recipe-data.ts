import { asc } from "drizzle-orm";
import { db } from "@/db";
import { recipeProducts, recipes } from "@/db/schema";
import type { Recipe } from "./recipes";

/** Every recipe by name, hidden ones and older versions too, since past fills name them. Server-side only. */
export async function loadRecipes(): Promise<Recipe[]> {
  const [all, products] = await Promise.all([
    db.select().from(recipes),
    db.select().from(recipeProducts).orderBy(asc(recipeProducts.position)),
  ]);
  const replaced = new Set(all.map((r) => r.replacesRecipeId));
  return all
    .map((r) => ({
      id: r.id,
      name: r.name,
      products: products
        .filter((p) => p.recipeId === r.id)
        .map(({ product, perGallon, unit }) => ({ product, perGallon, unit })),
      isHidden: r.hiddenAt !== null,
      isReplaced: replaced.has(r.id),
      replacesRecipeId: r.replacesRecipeId,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}
