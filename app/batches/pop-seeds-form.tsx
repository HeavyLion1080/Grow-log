"use client";

import { startTransition, useActionState, useState } from "react";
import { MAX_PHENOS_PER_ADD } from "../strains/pheno-range";
import { popSeeds, type PopSeedsState } from "./actions";
import type { RoomOption } from "./batch-form";
import { ExistingFields } from "./existing-fields";
import { emptyNumbers, numberList, popNumbers, popPreview, type PopPheno } from "./pop-numbers";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { ZoneOptions } from "./zone-options";

export type PopStrainOption = {
  id: string;
  name: string;
  breeder: string;
  isAutoflower: boolean;
  /** Its phenos, to use the empty ones first (T92). */
  phenos: PopPheno[];
};

const SEED_STAGES = ["Seedling", "Veg", "Flower"] as const;
const initialState: PopSeedsState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** A Pop seeds button that opens the form. Closing the form clears it. */
export function PopSeeds({ strains, rooms }: { strains: PopStrainOption[]; rooms: RoomOption[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [added, setAdded] = useState<string>();

  if (!isOpen) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => {
            setAdded(undefined);
            setIsOpen(true);
          }}
          className="self-start rounded bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Pop seeds
        </button>
        {added && <p className="text-sm text-green-700">{added}</p>}
      </div>
    );
  }
  return (
    <PopSeedsForm
      strains={strains}
      rooms={rooms}
      onClose={(message) => {
        setAdded(message);
        setIsOpen(false);
      }}
    />
  );
}

function PopSeedsForm({
  strains,
  rooms,
  onClose,
}: {
  strains: PopStrainOption[];
  rooms: RoomOption[];
  onClose: (added?: string) => void;
}) {
  const [strainId, setStrainId] = useState("");
  const [count, setCount] = useState("");
  const [isExisting, setIsExisting] = useState(false);
  const [useEmpty, setUseEmpty] = useState(true);
  const [pickedDate, setPickedDate] = useState<string>();
  const today = useToday();

  const [state, save, pending] = useActionState(
    async (_prev: PopSeedsState, formData: FormData) => {
      const result = await popSeeds(formData);
      if (result.added) onClose(result.added);
      return result;
    },
    initialState,
  );

  const strain = strains.find((s) => s.id === strainId);
  const empty = strain ? emptyNumbers(strain.phenos) : [];
  const numbers =
    strain && count ? popNumbers(strain.phenos, Number(count), useEmpty && empty.length > 0) : undefined;
  const isUsingEmpty = useEmpty && empty.length > 0;

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("timeZone", deviceTimeZone());
        if (isUsingEmpty) formData.set("useEmpty", "on");
        if (numbers && typeof numbers !== "string") {
          formData.set("numbers", [...numbers.reused, ...numbers.made].join(","));
        }
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <h2 className="font-medium">Pop seeds</h2>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Strain</span>
        <select
          name="strainId"
          required
          value={strainId}
          onChange={(e) => setStrainId(e.target.value)}
          className={inputClass}
        >
          <option value="">Pick a strain</option>
          {strains.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.breeder})
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Number of seeds</span>
        <input
          name="count"
          type="number"
          min={1}
          max={MAX_PHENOS_PER_ADD}
          step={1}
          required
          value={count}
          onChange={(e) => setCount(e.target.value)}
          placeholder="30"
          className={`${inputClass} w-28`}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Label for every batch</span>
        <input name="label" required placeholder="Dec seeds" className={inputClass} />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Zone</span>
        <select name="zoneId" required className={inputClass}>
          <option value="">Pick a zone</option>
          <ZoneOptions rooms={rooms} />
        </select>
      </label>

      {empty.length > 0 && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={useEmpty}
            onChange={(e) => setUseEmpty(e.target.checked)}
            className="mt-1"
          />
          <span>
            Use the phenos with no batch yet first ({numberList(empty)})
            <span className="block text-zinc-600 dark:text-zinc-400">
              Untick this if those numbers stand for plants you grew before, so the new seeds get new
              numbers.
            </span>
          </span>
        </label>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isExisting}
          onChange={(e) => setIsExisting(e.target.checked)}
        />
        Already growing
      </label>

      {isExisting ? (
        <ExistingFields
          stages={SEED_STAGES}
          origin="seed"
          isAutoflower={strain?.isAutoflower ?? false}
        />
      ) : (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Date sown</span>
          <input
            name="date"
            type="date"
            required
            max={today || undefined}
            value={pickedDate ?? today}
            onChange={(e) => setPickedDate(e.target.value)}
            className={`${inputClass} self-start`}
          />
        </label>
      )}

      {numbers && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {typeof numbers === "string" ? numbers : popPreview(numbers)}
        </p>
      )}
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

      <TestDatabaseNote />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : "Pop seeds"}
        </button>
        <button type="button" onClick={() => onClose()} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}
