"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { logFollowUps, type VoidState } from "./actions";
import { BatchChecklist, tickedWith } from "./batch-checklist";
import { batchCount } from "./batch-count";
import type { RoomOption } from "./batch-form";
import { EstimatedTag } from "./estimated-tag";
import type { OpenItem } from "./follow-ups";
import { formatDay } from "./format-day";
import { MAX_NOTES_LENGTH } from "./limits";
import { ResponseInput } from "./see-inputs";
import { tagClass } from "./tag-class";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { ASPECT_NAMES } from "@/db/see-and-do";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

type Item = OpenItem & { batchId: string; zoneId?: string; plantCount?: number; strainName?: string; phenoNumber?: number; label?: string };

/**
 * A training waiting for a response, or a problem that's still open, with a form to answer it. `items`
 * are the same one on one or more batches, which get the same answer.
 */
export function FollowUp({ items, rooms = [] }: { items: Item[]; rooms?: RoomOption[] }) {
  const [isOpen, setIsOpen] = useState(false);
  // How bad it is, if it's the same on each of them. If not, each batch says its own in the list.
  const isSame = new Set(items.map((i) => i.how)).size === 1;
  const how = isSame ? items[0].how : "differs by batch";
  const [{ kind, name, aspect, isHerm, occurredAt, isEstimated }] = items;
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-2">
        <span className="font-medium wrap-anywhere">{name}</span>
        {aspect && <span className={tagClass}>{ASPECT_NAMES[aspect]}</span>}
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          {how && `${how} · `}
          {formatDay(occurredAt)}
          {items.length > 1 && `, ${batchCount(items.length)}`}
          {isEstimated && <EstimatedTag />}
        </span>
      </p>
      {isOpen ? (
        <FollowUpForm items={items} rooms={rooms} onClose={() => setIsOpen(false)} />
      ) : (
        <button
          type="button"
          aria-label={`${kind === "training" ? "Log the response to" : isHerm ? "Dealt with:" : "Cleared up:"} ${name}`}
          onClick={() => setIsOpen(true)}
          className="min-h-12 self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
        >
          {kind === "training" ? "Log the response" : isHerm ? "Dealt with" : "Cleared up"}
        </button>
      )}
    </>
  );
}

function FollowUpForm({ items, rooms, onClose }: { items: Item[]; rooms: RoomOption[]; onClose: () => void }) {
  const today = useToday();
  const { kind } = items[0];
  const valueOf = (i: Item) => `${i.batchId}:${i.eventId}`;
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(items.map(valueOf)));
  const count = items.filter((i) => ticked.has(valueOf(i))).length;
  const [state, save, pending] = useSaveAction(async (_prev: VoidState, formData: FormData) => {
    const result = await logFollowUps(formData);
    if (result.ok) onClose();
    return result;
  }, {});

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("kind", kind);
        formData.set("timeZone", deviceTimeZone());
        startTransition(() => save(formData));
      }}
      className="flex w-full flex-col gap-3"
    >
      {kind === "training" ? (
        <ResponseInput />
      ) : (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {items[0].isHerm
            ? "Once the flowers are picked off, or the plant is out. It leaves Home and the pollen warnings, and stays in the history. Keep checking it: if it makes new ones, log a herm again."
            : "Only once it's gone. Log a spray or other treatment along the way with Add note."}
        </p>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Date</span>
        <input name="date" type="date" required max={today || undefined} defaultValue={today} className={`${inputClass} self-start`} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Notes (optional)</span>
        <textarea
          name="notes"
          rows={2}
          maxLength={MAX_NOTES_LENGTH}
          placeholder={items[0].isHerm ? "What you did about it" : kind === "problem" ? "What cleared it up" : undefined}
          className={inputClass}
        />
      </label>
      {items.length === 1 ? (
        <input type="hidden" name="item" value={valueOf(items[0])} />
      ) : (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            All ticked batches get the same answer. Untick the ones that differ and answer them after.
          </p>
          <BatchChecklist
            items={items.map((i) => ({
              value: valueOf(i),
              zoneId: i.zoneId,
              plantCount: i.plantCount,
              content: (
                <>
                  {i.strainName} #{i.phenoNumber} <span className="text-zinc-500">{i.label}</span>
                  {i.how && ` · ${i.how}`}
                </>
              ),
            }))}
            rooms={rooms}
            name="item"
            ticked={ticked}
            onTick={(values, isTicked) => setTicked((prev) => tickedWith(prev, values, isTicked))}
            startsOpen
          />
        </>
      )}
      {state.error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <TestDatabaseNote />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || count === 0}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : count === 0 ? "Tick some batches" : items.length > 1 ? `Save on ${batchCount(count)}` : "Save"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}
