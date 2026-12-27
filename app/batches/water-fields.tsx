"use client";

import Link from "next/link";
import { useState } from "react";
import { WATER_UNITS, type WateredAs, type WaterUnit } from "@/db/watering";
import { amountText, perGallonText, type Recipe } from "../recipes/recipes";
import { NumberField } from "../rooms/moment-fields";
import { tapLinkClass } from "../tap-size";
import { gallonsToMix, readAmount } from "./watering";

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** What one watering was (T117). With a recipe and an amount it says how much to mix for the ticked plants. */
export function WaterFields({ recipes, plants }: { recipes: Recipe[]; plants: number }) {
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<WaterUnit>("gal");
  const [measuredAs, setMeasuredAs] = useState<WateredAs>("per_plant");
  const [recipeId, setRecipeId] = useState("");
  const recipe = recipes.find((r) => r.id === recipeId);
  // Read like the save reads it, so a number it refuses never shows as a mix.
  const typed = readAmount(amount).value ?? 0;
  const gallons = typed > 0 ? gallonsToMix({ amount: typed, unit, measuredAs }, plants) : 0;
  // Two decimals, but a small mix for a few clones still shows.
  const shown = `${gallons.toLocaleString("en-US", { maximumFractionDigits: gallons < 0.1 ? 3 : 2 })} ${gallons === 1 ? "gallon" : "gallons"}`;
  const forPlants = measuredAs === "per_plant" ? ` for ${plants} ${plants === 1 ? "plant" : "plants"}` : "";
  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">How much? (optional)</legend>
        <div className="flex flex-wrap gap-2">
          <input
            name="amount"
            aria-label="Amount"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${inputClass} w-24`}
          />
          <select name="unit" aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value as WaterUnit)} className={inputClass}>
            {WATER_UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <select
            name="measuredAs"
            aria-label="For each plant or in total"
            value={measuredAs}
            onChange={(e) => setMeasuredAs(e.target.value as WateredAs)}
            className={inputClass}
          >
            <option value="per_plant">for each plant</option>
            <option value="total">for all of them together</option>
          </select>
        </div>
        {/* Catches 500 typed as ml while it still says gal. */}
        {gallons > 0 && <p className="text-sm text-zinc-600 dark:text-zinc-400">{`${shown} in total${forPlants}`}</p>}
      </fieldset>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Recipe</span>
        <select name="recipeId" value={recipeId} onChange={(e) => setRecipeId(e.target.value)} className={inputClass}>
          <option value="">None</option>
          {recipes
            .filter((r) => !r.isHidden || r.id === recipeId)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.isHidden && " (older version)"}
              </option>
            ))}
        </select>
      </label>
      {recipes.every((r) => r.isHidden) && (
        <Link href="/recipes" className={`${tapLinkClass} self-start text-sm`}>
          Add a recipe
        </Link>
      )}
      {recipe && (
        <div className="flex flex-col gap-1 rounded border border-zinc-300 p-3 text-sm dark:border-zinc-700">
          <p className="font-medium">
            {gallons > 0
              ? `Mix for ${shown}`
              : typed > 0
                ? "Tick the batches to see how much to mix"
                : "Type how much to see what to mix"}
          </p>
          <ol className="flex flex-col gap-1">
            {recipe.products.map((p, i) => (
              <li key={i}>
                {p.product}: {gallons > 0 ? `${amountText(p, gallons)} (${perGallonText(p)})` : perGallonText(p)}
              </li>
            ))}
          </ol>
        </div>
      )}
      <details>
        <summary className="text-sm font-medium">EC, pH and runoff (optional)</summary>
        <div className="flex flex-col gap-3 pt-1">
          <fieldset>
            <legend className="mb-1 text-sm">Going in</legend>
            <div className="flex flex-wrap gap-3">
              <NumberField name="ec" label="EC" unit="mS/cm" />
              <NumberField name="ph" label="pH" />
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1 text-sm">Runoff, from a few pots is fine</legend>
            <div className="flex flex-wrap gap-3">
              <NumberField name="runoffEc" label="Runoff EC" unit="mS/cm" />
              <NumberField name="runoffPh" label="Runoff pH" />
            </div>
          </fieldset>
        </div>
      </details>
    </>
  );
}
