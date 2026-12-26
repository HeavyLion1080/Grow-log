"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import type { Origin } from "@/db/origins";
import { createStrain, type CreateStrainState } from "./actions";
import { phenoNumbers } from "./pheno-range";
import { StrainFields } from "./strain-fields";
import { tapLinkClass } from "../tap-size";

const initialState: CreateStrainState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

// The number inputs are uncontrolled; a row only carries its starting value. A new strain starts
// with no phenos (T92): Pop seeds makes them when the seeds are sown.
type Row = { key: number; number?: number };
const emptyRows: Row[] = [];

export function StrainForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, save, pending] = useActionState(
    async (prev: CreateStrainState, formData: FormData) => {
      const result = await createStrain(prev, formData);
      if (result.ok) formRef.current?.reset();
      return result;
    },
    initialState,
  );
  const [rows, setRows] = useState<Row[]>(emptyRows);
  const [typed, setTyped] = useState("");
  const [rangeError, setRangeError] = useState<string>();
  // Seed or Clone (T180): the Phenos box is only for a cut.
  const [origin, setOrigin] = useState<Origin>();
  // A browser that restores the form on Back can tick a radio without telling React.
  useEffect(() => {
    const checked = formRef.current?.querySelector<HTMLInputElement>("input[name=origin]:checked");
    if (checked) setOrigin(checked.value as Origin);
  }, []);

  // After a strain is saved, go back to a single empty row.
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (state.ok) {
      setRows(emptyRows);
      setTyped("");
      setOrigin(undefined);
    }
  }

  const nextKey = () => Math.max(-1, ...rows.map((r) => r.key)) + 1;

  function addRange() {
    const numbers = phenoNumbers(typed);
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
    setTyped("");
  }

  return (
    <form
      ref={formRef}
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <StrainFields onOriginChange={setOrigin} />

      {origin === undefined && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Pick where it came from.</p>
      )}
      {origin === "seed" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          No phenos yet: Pop seeds makes them when you sow, numbered #1, #2… in the order they&apos;re
          sown, across every pack of this strain. A number is never used twice.
        </p>
      )}

      {/* Only for a cut. Disabled, not removed, for a seed, so nothing in it is sent and what was
          typed comes back on switching to Clone (T180). */}
      <fieldset
        disabled={origin !== "clone"}
        hidden={origin !== "clone"}
        className="flex flex-col gap-2"
      >
        <legend className="mb-1 text-sm font-medium">Phenos</legend>

        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Add the cut&apos;s pheno number, e.g. 33.
        </p>

        {/* Quick add. This input has no name, so it isn't submitted. */}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addRange();
              }
            }}
            placeholder="1 to 10, or 1, 7, 17"
            aria-label="Pheno numbers"
            className={`${inputClass} w-48`}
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

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.warning && !pending && (
        <div role="alert" className="flex flex-col gap-2 text-sm text-amber-700 dark:text-amber-500">
          <p>{state.warning}</p>
        </div>
      )}
      {state.ok && !pending && (
        <p className="text-sm text-green-700">
          Strain added.
          {state.added?.origin === "seed" && (
            <>
              {" "}
              <Link href={`/batches?pop=${state.added.id}`} className={tapLinkClass}>
                Make batches from this strain
              </Link>{" "}
              with Pop seeds.
            </>
          )}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Adding…" : "Add strain"}
      </button>
      {/* After Add strain, so Enter in a field asks again instead of saying yes. Sent with the
          warning, so the server only saves what was asked about. */}
      {state.warning && !pending && (
        <button
          type="submit"
          name="acceptedWarning"
          value={state.warning}
          className="self-start rounded border px-3 py-2 text-sm"
        >
          Add strain anyway
        </button>
      )}
    </form>
  );
}
