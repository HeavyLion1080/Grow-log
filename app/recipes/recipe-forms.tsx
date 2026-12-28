"use client";

import { useRef, useState } from "react";
import { RECIPE_UNITS } from "@/db/recipe-units";
import { HideButton } from "../rooms/hide-button";
import { inputClass } from "../rooms/table-fields";
import { Buttons, useSave } from "../save-form";
import { saveRecipe } from "./recipe-actions";
import { MAX_PRODUCTS, perGallonText, type Product, type Recipe } from "./recipes";

const buttonClass = "self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
type Start = { name?: string; products?: Product[]; replaces?: string };

export function AddRecipe() {
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) return <RecipeForm start={{}} onClose={() => setIsOpen(false)} />;
  return (
    <button type="button" onClick={() => setIsOpen(true)} className={buttonClass}>
      Add recipe
    </button>
  );
}

/** One recipe with what's in it, and its Edit (which can hide it) and Copy. */
export function RecipeCard({ recipe }: { recipe: Recipe }) {
  const [start, setStart] = useState<Start>();
  const { name, products } = recipe;
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <h2 className="font-medium">{name}</h2>
      <ol className="flex flex-col gap-1 text-sm">
        {products.map((p, i) => (
          <li key={i}>
            {p.product}: {perGallonText(p)}
          </li>
        ))}
      </ol>
      {start ? (
        <>
          <RecipeForm start={start} onClose={() => setStart(undefined)} />
          {start.replaces && <HideButton kind="recipe" id={recipe.id} name={name} />}
        </>
      ) : (
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setStart({ name, products, replaces: recipe.id })}
              aria-label={`Edit ${name}`}
              className={buttonClass}
            >
              Edit
            </button>
            {/* A stage or week often only changes the strength. */}
            <button
              type="button"
              onClick={() => setStart({ name: `${name} copy`, products })}
              aria-label={`Copy ${name}`}
              className={buttonClass}
            >
              Copy
            </button>
          </div>
      )}
    </li>
  );
}

type Row = { key: number; product?: Product };

function RecipeForm({ start, onClose }: { start: Start; onClose: () => void }) {
  const lastKey = useRef(100);
  const [rows, setRows] = useState<Row[]>(() =>
    (start.products ?? [undefined, undefined]).map((product, key) => ({ key, product })),
  );
  // Kept until it saves. Something changed after an error gets a new ID, so it's never taken as saved.
  const [id, setId] = useState(() => crypto.randomUUID());
  const { error, pending, submit } = useSave(saveRecipe, onClose);
  const changed = () => {
    if (error) setId(crypto.randomUUID());
  };
  return (
    <form
      onChange={changed}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("id", id);
        if (start.replaces) data.set("replaces", start.replaces);
        submit(data);
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Recipe name</span>
        <input name="name" required autoComplete="off" placeholder="Bloom, week 4" defaultValue={start.name} className={inputClass} />
      </label>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium">What goes in a gallon, in the order you mix it</legend>
        {rows.map(({ key, product }, i) => (
          <div key={key} className="flex flex-col gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
            <label className="flex flex-col gap-1 text-sm">
              Product {i + 1}
              <input name="product" autoComplete="off" defaultValue={product?.product} className={inputClass} />
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-sm">
                Per gallon
                <input name="amount" inputMode="decimal" autoComplete="off" defaultValue={product?.perGallon} className={`${inputClass} w-24`} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Unit
                <select name="unit" defaultValue={product?.unit ?? "g"} className={inputClass}>
                  {RECIPE_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>
              {rows.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove product ${i + 1}`}
                  onClick={() => {
                    setRows(rows.filter((r) => r.key !== key));
                    changed();
                  }}
                  className="px-3 text-sm text-red-600"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        ))}
        {rows.length < MAX_PRODUCTS && (
          <button type="button" onClick={() => setRows([...rows, { key: ++lastKey.current }])} className={buttonClass}>
            Add product
          </button>
        )}
      </fieldset>
      {start.replaces && (
        <p className="text-xs text-zinc-500">Fills you logged before keep the recipe as it was.</p>
      )}
      <Buttons error={error} pending={pending} onClose={onClose} />
    </form>
  );
}
