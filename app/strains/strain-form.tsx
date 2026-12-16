"use client";

import { useActionState, useRef, useState } from "react";
import { ORIGIN_LABELS, ORIGINS } from "@/db/origins";
import { createStrain, type CreateStrainState } from "./actions";
import { phenoRange } from "./pheno-range";

const initialState: CreateStrainState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

// The number inputs are uncontrolled; a row only carries its starting value.
type Row = { key: number; number?: number };
const emptyRows: Row[] = [{ key: 0 }];

export function StrainForm() {
  const [state, action, pending] = useActionState(createStrain, initialState);
  const [rows, setRows] = useState<Row[]>(emptyRows);
  const [seeds, setSeeds] = useState("");
  const [start, setStart] = useState("1");
  const [rangeError, setRangeError] = useState<string>();
  const formRef = useRef<HTMLFormElement>(null);

  // After a strain is saved, go back to a single empty row.
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (state.ok) {
      setRows(emptyRows);
      setSeeds("");
      setStart("1");
    }
  }

  const nextKey = () => Math.max(-1, ...rows.map((r) => r.key)) + 1;

  function addRange() {
    const numbers = phenoRange(Number(start), Number(seeds));
    if (typeof numbers === "string") {
      setRangeError(numbers);
      return;
    }
    setRangeError(undefined);
    // Replace the starting row if it is the only one and still empty.
    const inputs = formRef.current?.querySelectorAll<HTMLInputElement>("input[name=pheno_number]");
    const onlyEmptyRow = inputs?.length === 1 && inputs[0].value === "";
    const keep = onlyEmptyRow ? [] : rows;
    const base = nextKey();
    setRows([...keep, ...numbers.map((number, i) => ({ key: base + i, number }))]);
    setStart(String(numbers[numbers.length - 1] + 1));
  }

  return (
    <form
      ref={formRef}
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

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Came from</legend>
        <div className="flex gap-4">
          {ORIGINS.map((o) => (
            <label key={o} className="flex items-center gap-2 text-sm">
              <input type="radio" name="origin" value={o} required />
              {ORIGIN_LABELS[o]}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isAutoflower" />
        Autoflower (flowers by age, no flip to 12/12)
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Phenos</legend>

        {/* Quick add. These inputs have no name, so they aren't submitted. */}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Phenos</span>
          <input
            type="number"
            min={1}
            value={seeds}
            onChange={(e) => setSeeds(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addRange();
              }
            }}
            placeholder="10"
            aria-label="Number of phenos"
            className={`${inputClass} w-20`}
          />
          <span>starting at #</span>
          <input
            type="number"
            min={1}
            value={start}
            onChange={(e) => setStart(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addRange();
              }
            }}
            aria-label="Starting pheno number"
            className={`${inputClass} w-20`}
          />
          <button type="button" onClick={addRange} className="rounded border px-3 py-2">
            Add
          </button>
        </div>
        {rangeError && <p className="text-sm text-red-600">{rangeError}</p>}

        {rows.map((row, i) => (
          <div key={row.key} className="flex items-center gap-3">
            <span className="text-zinc-500">#</span>
            <input
              name="pheno_number"
              type="number"
              min={1}
              step={1}
              defaultValue={row.number}
              aria-label="Pheno number"
              className={`${inputClass} w-24`}
            />
            <label className="flex items-center gap-1 text-sm">
              <input type="checkbox" name="pheno_keeper" value={i} />
              Keeper
            </label>
            <button
              type="button"
              onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
              className="text-sm text-zinc-500 underline"
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setRows((rs) => [...rs, { key: nextKey() }])}
          className="self-start text-sm underline"
        >
          Add one pheno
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
