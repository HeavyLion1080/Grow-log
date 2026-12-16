"use client";

import { startTransition, useActionState, useState } from "react";
import { MAX_PHENOS_PER_ADD, phenoRange } from "../strains/pheno-range";
import { popSeeds, type PopSeedsState } from "./actions";
import type { RoomOption } from "./batch-form";
import { ExistingFields } from "./existing-fields";
import { deviceTimeZone, useToday } from "./use-today";

export type PopStrainOption = {
  id: string;
  name: string;
  breeder: string;
  isAutoflower: boolean;
  nextNumber: number;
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
  const numbers = strain && count ? phenoRange(strain.nextNumber, Number(count)) : undefined;

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("timeZone", deviceTimeZone());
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
          {rooms.map((r) => (
            <optgroup key={r.id} label={r.name}>
              {r.zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>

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

      {Array.isArray(numbers) && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {numbers.length === 1
            ? `Makes pheno #${numbers[0]}, with a batch of 1 plant.`
            : `Makes phenos #${numbers[0]} to #${numbers[numbers.length - 1]}, each with a batch of 1 plant.`}
        </p>
      )}
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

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
