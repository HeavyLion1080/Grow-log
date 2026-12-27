import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { HideButton } from "@/app/rooms/hide-button";
import { Suspense } from "react";
import { connection } from "next/server";
import { loadRecipes } from "./recipe-data";
import { AddRecipe, RecipeCard } from "./recipe-forms";

async function RecipeList() {
  await connection();
  await requirePageAccess();
  const all = (await loadRecipes()).filter((r) => !r.isReplaced);
  const shown = all.filter((r) => !r.isHidden);
  const hidden = all.filter((r) => r.isHidden);
  return (
    <>
      <AddRecipe />
      {shown.length === 0 && <p className="text-zinc-500">No recipes yet.</p>}
      <ul className="flex flex-col gap-3">
        {shown.map((r) => (
          <RecipeCard key={r.id} recipe={r} />
        ))}
      </ul>
      {hidden.length > 0 && (
        <details>
          <summary className="text-sm text-zinc-600 dark:text-zinc-400">
            {hidden.length} hidden {hidden.length === 1 ? "recipe" : "recipes"}
          </summary>
          <ul className="flex flex-col gap-2 pb-2">
            {hidden.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm">{r.name}</span>
                <HideButton kind="recipe" id={r.id} name={r.name} isHidden />
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export default function RecipesPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <HomeAndBack href="/rooms">Back to Rooms</HomeAndBack>
      <ReloadOnReturn />
      <h1 className="text-2xl font-semibold">Recipes</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading recipes…</p>}>
        <RecipeList />
      </Suspense>
    </main>
  );
}
