"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { ORIGIN_LABELS, ORIGINS, type Origin } from "@/db/origins";
import type { RoomType } from "@/db/room-types";
import { createBatch, type CreateBatchState } from "./actions";
import { ExistingFields } from "./existing-fields";
import { CURRENT_STAGES } from "./existing-steps";
import { MAX_PLANT_COUNT } from "./limits";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { ZoneOptions } from "./zone-options";

export type StrainOption = {
  id: string;
  name: string;
  breeder: string;
  isAutoflower: boolean;
  phenos: { id: string; number: number; isKeeper: boolean }[];
};
export type RoomOption = {
  id: string;
  name: string;
  /** What the room is used for (T56). Only a label: Home's room view shows it (T169). */
  type?: RoomType;
  tables: { id: string; name: string; zones: { id: string; label: string }[] }[];
};

const initialState: CreateBatchState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** Adds a new batch, or one that's already growing if `existing` is set. */
export function BatchForm({
  strains,
  rooms,
  existing,
}: {
  strains: StrainOption[];
  rooms: RoomOption[];
  existing?: { onClose: (added: boolean) => void };
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [strainId, setStrainId] = useState("");
  const [origin, setOrigin] = useState<Origin>();
  const [pickedDate, setPickedDate] = useState<string>();
  const today = useToday();

  const [state, save, pending] = useActionState(
    async (_prev: CreateBatchState, formData: FormData) => {
      const result = await createBatch(formData);
      if (result.ok && existing) {
        existing.onClose(true);
      } else if (result.ok) {
        formRef.current?.reset();
        setStrainId("");
        setOrigin(undefined);
        setPickedDate(undefined);
      }
      return result;
    },
    initialState,
  );

  const strain = strains.find((s) => s.id === strainId);
  const phenos = strain?.phenos ?? [];

  return (
    <form
      ref={formRef}
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("timeZone", deviceTimeZone());
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      {existing && <h2 className="font-medium">Add existing batch</h2>}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Strain</span>
        <select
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
        <span className="text-sm font-medium">Pheno</span>
        {/* Keyed so changing the strain clears the pheno. */}
        <select key={strainId} name="phenoId" required disabled={!strainId} className={inputClass}>
          <option value="">{strainId ? "Pick a pheno" : "Pick a strain first"}</option>
          {phenos.map((p) => (
            <option key={p.id} value={p.id}>
              #{p.number}
              {p.isKeeper ? " (keeper)" : ""}
            </option>
          ))}
        </select>
      </label>

      {!existing && (
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Started from</legend>
          <div className="flex gap-4">
            {ORIGINS.map((o) => (
              <label key={o} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="origin"
                  value={o}
                  required
                  checked={origin === o}
                  onChange={() => setOrigin(o)}
                />
                {ORIGIN_LABELS[o]}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Label</span>
        <input name="label" required placeholder="Jan clones" className={inputClass} />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{existing ? "Plant count now" : "Plant count"}</span>
        <input
          name="plantCount"
          type="number"
          min={1}
          max={MAX_PLANT_COUNT}
          step={1}
          required
          placeholder="12"
          className={`${inputClass} w-28`}
        />
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isMother" />
        Mother
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{existing ? "Current zone" : "Starting zone"}</span>
        <select name="zoneId" required className={inputClass}>
          <option value="">Pick a zone</option>
          <ZoneOptions rooms={rooms} />
        </select>
      </label>

      {existing ? (
        <ExistingFields stages={CURRENT_STAGES} isAutoflower={strain?.isAutoflower ?? false} />
      ) : (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">
            {origin === "seed" ? "Date sown" : origin === "clone" ? "Date cloned" : "Date started"}
          </span>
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

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && !pending && <p className="text-sm text-green-700">Batch added.</p>}

      <TestDatabaseNote />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Adding…" : "Add batch"}
        </button>
        {existing && (
          <button
            type="button"
            onClick={() => existing.onClose(false)}
            disabled={pending}
            className="px-4 py-2"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
