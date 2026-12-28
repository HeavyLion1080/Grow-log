"use client";

import Link from "next/link";
import { useState } from "react";
import { WATER_UNITS, type WateredAs, type WaterUnit } from "@/db/watering";
import { amountText, perGallonText, type Recipe } from "../recipes/recipes";
import { NumberField } from "../rooms/moment-fields";
import { tapLinkClass } from "../tap-size";
import { newestRecipe, type Amount } from "../programs/programs";
import { formatDay } from "./format-day";
import { useToday } from "./use-today";
import { gallonsToMix, readAmount, type SameAgain } from "./watering";

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

type AmountState = { amount: string; unit: WaterUnit; measuredAs: WateredAs };

/** How much, in what, and for each plant or all together. The total is under it. */
export function AmountFields({ value, onChange, plants, label = "How much? (optional)" }: { value: AmountState; onChange: (next: AmountState) => void; plants?: number; label?: string }) {
  const gallons = plants === undefined ? 0 : gallonsOf(value, plants);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        <input
          name="amount"
          aria-label="Amount"
          inputMode="decimal"
          autoComplete="off"
          value={value.amount}
          onChange={(e) => onChange({ ...value, amount: e.target.value })}
          className={`${inputClass} w-24`}
        />
        <select
          name="unit"
          aria-label="Unit"
          value={value.unit}
          onChange={(e) => onChange({ ...value, unit: e.target.value as WaterUnit })}
          className={inputClass}
        >
          {WATER_UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <select
          name="measuredAs"
          aria-label="For each plant or in total"
          value={value.measuredAs}
          onChange={(e) => onChange({ ...value, measuredAs: e.target.value as WateredAs })}
          className={inputClass}
        >
          <option value="per_plant">for each plant</option>
          <option value="total">for all of them together</option>
        </select>
      </div>
      {/* Catches 500 typed as ml while it still says gal. */}
      {gallons > 0 && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {`${gallonsShown(gallons)} in total${value.measuredAs === "per_plant" ? ` for ${plants} ${plants === 1 ? "plant" : "plants"}` : ""}`}
        </p>
      )}
    </fieldset>
  );
}

/** Read like the save reads it, so a number it refuses never shows as a mix. */
const gallonsOf = ({ amount, unit, measuredAs }: AmountState, plants: number) =>
  gallonsToMix({ amount: readAmount(amount).value ?? 0, unit, measuredAs }, plants);

/** Two decimals, but a small mix for a few clones still shows. */
export const gallonsShown = (gallons: number) =>
  `${gallons.toLocaleString("en-US", { maximumFractionDigits: gallons < 0.1 ? 3 : 2 })} ${gallons === 1 ? "gallon" : "gallons"}`;

export const amountState = (start?: Amount): AmountState => ({
  amount: start ? String(start.amount) : "",
  unit: start?.unit ?? "gal",
  measuredAs: start?.measuredAs ?? "per_plant",
});

/** How much of each product goes in, or per gallon while the amount isn't known. */
export function Mix({ recipe, gallons, empty }: { recipe: Recipe; gallons?: number; empty?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded border border-zinc-300 p-3 text-sm dark:border-zinc-700">
      <p className="font-medium">{gallons ? `Mix for ${gallonsShown(gallons)}` : (empty ?? "What goes in a gallon")}</p>
      <ol className="flex flex-col gap-1">
        {recipe.products.map((p, i) => (
          <li key={i}>
            {p.product}: {gallons ? `${amountText(p, gallons)} (${perGallonText(p)})` : perGallonText(p)}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * What one watering was (T117). With a recipe and an amount it says how much to mix for the ticked
 * plants. For a program's turn (T24) it starts on the planned amount, and the recipe is the step's.
 */
export function WaterFields({ recipes = [], plants, again, turn }: { recipes?: Recipe[]; plants: number; again?: SameAgain; turn?: { amount?: Amount; recipe?: Recipe; isFeeding: boolean } }) {
  const [amount, setAmount] = useState(() => amountState(turn?.amount));
  const [recipeId, setRecipeId] = useState("");
  const recipe = turn ? turn.recipe : recipes.find((r) => r.id === recipeId);
  const gallons = gallonsOf(amount, plants);
  // Mixed as it is now, if it was changed since.
  const newest = again?.recipeId ? newestRecipe(recipes, again.recipeId) : undefined;
  // Days follow the device, which the server doesn't know.
  const today = useToday();
  return (
    <>
      {again && today && (
        <button
          type="button"
          onClick={() => {
            setAmount(again.amount === null ? amountState() : amountState({ amount: again.amount, unit: again.unit!, measuredAs: again.measuredAs! }));
            setRecipeId(newest?.id ?? "");
          }}
          className="self-start rounded border border-zinc-300 px-3 py-2 text-left text-sm dark:border-zinc-700"
        >
          Same as {formatDay(again.occurredAt)}: {again.text}
          {newest && newest.id !== again.recipeId && ", a recipe that was changed since"}
        </button>
      )}
      <AmountFields value={amount} onChange={setAmount} plants={plants} />
      {!turn && (
        <>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Recipe</span>
        <select name="recipeId" value={recipeId} onChange={(e) => setRecipeId(e.target.value)} className={inputClass}>
          <option value="">None</option>
          {recipes
            .filter((r) => !r.isHidden || r.id === recipeId)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.isReplaced ? " (older version)" : r.isHidden && " (hidden)"}
              </option>
            ))}
        </select>
      </label>
      {recipes.every((r) => r.isHidden) && (
        <Link href="/recipes" className={`${tapLinkClass} self-start text-sm`}>
          Add a recipe
        </Link>
      )}
        </>
      )}
      {recipe && (
        <Mix recipe={recipe} gallons={gallons} empty={readAmount(amount.amount).value ? "Tick the batches to see how much to mix" : "Type how much to see what to mix"} />
      )}
      {(!turn || turn.isFeeding) && (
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
      )}
    </>
  );
}
