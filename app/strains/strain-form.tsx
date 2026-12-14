"use client";

import { useActionState, useState } from "react";
import { createStrain, type CreateStrainState } from "./actions";

const initialState: CreateStrainState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

export function StrainForm() {
  const [state, action, pending] = useActionState(createStrain, initialState);
  // Stable keys for pheno rows; the inputs themselves are uncontrolled.
  const [rowKeys, setRowKeys] = useState<number[]>([0]);

  return (
    <form
      action={action}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Strain name</span>
        <input name="name" required placeholder="Gelato 41" className={inputClass} />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Breeder</span>
        <input name="breeder" required placeholder="Cookies" className={inputClass} />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Cross (optional)</span>
        <input name="cross" placeholder="Sunset Sherbet x Thin Mint GSC" className={inputClass} />
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Phenos</legend>
        {rowKeys.map((key, i) => (
          <div key={key} className="flex items-center gap-3">
            <span className="text-zinc-500">#</span>
            <input
              name="pheno_number"
              type="number"
              min={1}
              step={1}
              aria-label="Pheno number"
              placeholder={String(i + 1)}
              className={`${inputClass} w-24`}
            />
            <label className="flex items-center gap-1 text-sm">
              <input type="checkbox" name="pheno_keeper" value={i} />
              Keeper
            </label>
            <button
              type="button"
              onClick={() => setRowKeys((keys) => keys.filter((k) => k !== key))}
              className="text-sm text-zinc-500 underline"
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setRowKeys((keys) => [...keys, Math.max(-1, ...keys) + 1])}
          className="self-start text-sm underline"
        >
          Add pheno
        </button>
      </fieldset>

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && !pending && <p className="text-sm text-green-700">Strain added.</p>}

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Adding…" : "Add strain"}
      </button>
    </form>
  );
}
