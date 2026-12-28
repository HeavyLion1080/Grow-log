"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import type { NotedEvent } from "../batches/day-counter";
import { pastHarvestDays } from "../batches/harvest-time";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { TestDatabaseNote } from "../batches/test-database";
import type { FlowerTime } from "../strains/flower-time";
import { FlowerTimeInput } from "../strains/flower-time-input";
import { savePhenoTime, type PhenoTimeState } from "./actions";
import { phenoTimeKey } from "./pheno-time";

type Props = { phenoId: string; isAutoflower: boolean; own?: FlowerTime; /** The events of its batches, for when it was harvested before (T276). */ histories: NotedEvent[][] };

/** Gives a pheno its own flowering time (T47), which wins over the strain's. */
export function PhenoTime(props: Props) {
  const [isOpen, setIsOpen] = useState(false);
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const past = today ? pastHarvestDays(props.histories, props.isAutoflower, deviceTimeZone()) : [];
  if (isOpen) return <TimeForm {...props} past={past} onClose={() => setIsOpen(false)} />;
  return (
    <>
    {past.length > 0 && (
      <p className="text-sm">
        Harvested before on {props.isAutoflower ? "day" : "flower day"} {[...new Set(past)].join(", ")}{props.isAutoflower && " since sown"}.
      </p>
    )}
    <button
      type="button"
      onClick={() => setIsOpen(true)}
      className="min-h-12 self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
    >
      {props.own ? "Change its own time" : "Set its own time"}
    </button>
    </>
  );
}

function TimeForm({ phenoId, isAutoflower, own, past, onClose }: Props & { past: number[]; onClose: () => void }) {
  // As it was when the form opened, so a change on another device since isn't overwritten.
  const [opened] = useState({ isAutoflower, own });
  const [state, save, pending] = useSaveAction(async (_prev: PhenoTimeState, formData: FormData) => {
    const result = await savePhenoTime(formData);
    if (result.ok) onClose();
    return result;
  }, {});
  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("phenoId", phenoId);
        formData.set("opened", phenoTimeKey(opened.isAutoflower, opened.own));
        startTransition(() => save(formData));
      }}
      className="flex w-full flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      {/* Filled in from its past harvests until it has a time. Only saved with Save. */}
      <FlowerTimeInput
        isAutoflower={opened.isAutoflower}
        saved={opened.own ?? (past.length > 0 ? { min: past[0], max: past.at(-1)!, isFromSeed: opened.isAutoflower } : undefined)}
      />
      {!opened.own && past.length > 0 && <p className="text-sm">Filled in from when it was harvested before. Change it if you cut early or late.</p>}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        For this pheno only, instead of the strain&apos;s. Leave it empty to go by the strain&apos;s again.
        {!opened.isAutoflower && (
          <> It&apos;s the flower day you&apos;d chop it, so one more than &quot;Days in flower&quot; from a past run.</>
        )}
      </p>
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      <TestDatabaseNote />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}
