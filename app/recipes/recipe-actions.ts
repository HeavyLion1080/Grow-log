"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { recipeProducts, recipes } from "@/db/schema";
import { readRecipe, recipeValues } from "./recipes";

export type RecipeState = { error?: string; ok?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");
const STALE =
  "This recipe changed since this form opened, maybe on another device. Close the form and open it again. This change wasn't saved.";
const taken = (name: string) => `There's already a recipe called ${name}. Nothing was saved.`;

/**
 * Adds a recipe, or a new version of the one it replaces (`replaces`), which is hidden and kept as
 * it was for past fills. The ID comes from the device, so saving it twice saves it once.
 */
export async function saveRecipe(formData: FormData): Promise<RecipeState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = field(formData, "id");
  const replaces = field(formData, "replaces");
  if (!UUID.test(id) || (replaces && !UUID.test(replaces))) return { error: "Reload the page and try again." };
  const read = readRecipe(field(formData, "name"), {
    products: formData.getAll("product").map(String),
    amounts: formData.getAll("amount").map(String),
    units: formData.getAll("unit").map(String),
  });
  if (read.error !== undefined) return { error: read.error };

  let result: RecipeState;
  try {
    result = await db.transaction(async (tx): Promise<RecipeState> => {
      if (replaces) {
        const [old] = await tx.select().from(recipes).where(eq(recipes.id, replaces)).for("update");
        if (!old) return { error: STALE };
        // Sent again after the first one saved.
        const [saved] = await tx.select({ id: recipes.id }).from(recipes).where(eq(recipes.id, id));
        if (saved) return { ok: true };
        if (old.hiddenAt) return { error: STALE };
        const products = await tx.select().from(recipeProducts).where(eq(recipeProducts.recipeId, replaces)).orderBy(asc(recipeProducts.position));
        if (recipeValues({ name: old.name, products }) === recipeValues(read)) return { ok: true };
        await tx.update(recipes).set({ hiddenAt: new Date() }).where(eq(recipes.id, replaces));
      }
      const added = await tx
        .insert(recipes)
        .values({ id, name: read.name, replacesRecipeId: replaces || null })
        .onConflictDoNothing({ target: recipes.id })
        .returning({ id: recipes.id });
      if (added.length === 0) return { ok: true };
      await tx.insert(recipeProducts).values(read.products.map((p, position) => ({ ...p, recipeId: id, position })));
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "recipes_name_unique")) return { error: taken(read.name) };
    // Returned instead of thrown so the form keeps what was typed.
    console.error("saveRecipe failed", err);
    return { error: "Couldn't save the recipe. Nothing was saved. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/** Hides a recipe that isn't used any more, or brings it back. Past fills keep it either way. */
export async function setRecipeHidden({ id, isHidden }: { id: string; isHidden: boolean }): Promise<RecipeState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!UUID.test(String(id))) return { error: "Reload the page and try again." };
  let result: RecipeState;
  try {
    result = await db.transaction(async (tx): Promise<RecipeState> => {
      const [recipe] = await tx.select().from(recipes).where(eq(recipes.id, id)).for("update");
      if (!recipe) return { error: "That recipe doesn't exist." };
      const [newer] = await tx.select({ id: recipes.id }).from(recipes).where(eq(recipes.replacesRecipeId, id));
      if (newer) return { error: "This recipe was changed since this page loaded, maybe on another device. Reload the page. Nothing was changed." };
      await tx.update(recipes).set({ hiddenAt: isHidden === true ? new Date() : null }).where(eq(recipes.id, id));
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err, "recipes_name_unique")) {
      return { error: "Another recipe has this name now. Rename that one first. Nothing was changed." };
    }
    console.error("setRecipeHidden failed", err);
    return { error: `Couldn't ${isHidden ? "hide" : "bring back"} the recipe. Nothing was changed. Please try again.` };
  }
  if (result.ok) refresh();
  return result;
}
