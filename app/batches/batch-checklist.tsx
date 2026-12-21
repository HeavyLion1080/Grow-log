"use client";

import type { ReactNode } from "react";
import { zoneName } from "../rooms/zone-names";
import { plantCountLabel } from "./batch-count";
import type { RoomOption } from "./batch-form";
import type { Stage } from "./batch-status";
import { StageDay } from "./stage-day";
import { tagClass } from "./tag-class";

export type ChecklistItem = {
  /** Sent as the checkbox's value. */
  value: string;
  /** Where the batch is now. Batches with none go under "No zone yet". */
  zoneId?: string;
  /** What the row says, e.g. the batch's name and label. */
  content: ReactNode;
};

type Props = {
  items: ChecklistItem[];
  rooms: RoomOption[];
  /** The checkbox's name in the form. */
  name: string;
  ticked: ReadonlySet<string>;
  onTick: (values: string[], isTicked: boolean) => void;
};

/**
 * Batches to tick, grouped by zone in the order of the zone list (A2 before A10), each zone with
 * Tick all. Used by Move several and by a date fix on several batches.
 */
export function BatchChecklist({ items, rooms, name, ticked, onTick }: Props) {
  const groups = rooms
    .flatMap((r) =>
      r.tables.flatMap((t) =>
        t.zones.map((z) => ({
          key: z.id,
          name: zoneName(r.name, t.name, z.label),
          inZone: items.filter((b) => b.zoneId === z.id),
        })),
      ),
    )
    .concat({ key: "none", name: "No zone yet", inZone: items.filter((b) => !b.zoneId) })
    .filter((g) => g.inZone.length > 0);

  return groups.map(({ key, name: groupName, inZone }) => {
    const allTicked = inZone.every((b) => ticked.has(b.value));
    return (
      <fieldset key={key} className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{groupName}</legend>
        <button
          type="button"
          aria-label={`${allTicked ? "Untick" : "Tick"} all in ${groupName}`}
          onClick={() => onTick(inZone.map((b) => b.value), !allTicked)}
          className="self-start text-sm underline"
        >
          {allTicked ? "Untick all" : "Tick all"} ({inZone.length})
        </button>
        {inZone.map((b) => (
          <label key={b.value} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name={name}
              value={b.value}
              checked={ticked.has(b.value)}
              onChange={(e) => onTick([b.value], e.target.checked)}
            />
            <span>{b.content}</span>
          </label>
        ))}
      </fieldset>
    );
  });
}

export type RowBatch = {
  label: string;
  strainName: string;
  phenoNumber: number;
  stage?: Stage;
  stageStartedAt?: Date;
  isStageStartEstimated: boolean;
  isMother: boolean;
  /** The plants left now. */
  plantCount: number;
};

/** A row's content: name and label, then stage, day, plants and Mother tag, so a mother isn't ticked unseen. */
export function BatchRow({ batch: b }: { batch: RowBatch }) {
  return (
    <>
      {b.strainName} #{b.phenoNumber} <span className="text-zinc-500">{b.label}</span>{" "}
      <span className="flex flex-wrap items-center gap-x-2 text-zinc-600 dark:text-zinc-400">
        <StageDay
          stage={b.stage}
          startedAt={b.stageStartedAt}
          isEstimated={b.isStageStartEstimated}
        />
        <span>{plantCountLabel(b.plantCount)}</span>
        {b.isMother && <span className={tagClass}>Mother</span>}
      </span>
    </>
  );
}

/** Says how many of the ticked batches are mothers, which usually stay put. */
export function MotherNote({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <p className="text-sm text-amber-700 dark:text-amber-500">
      {count === 1 ? "1 ticked batch is a mother." : `${count} ticked batches are mothers.`}
    </p>
  );
}

/** A set of ticked values, with a function that ticks or unticks several at once. */
export function tickedWith(
  prev: ReadonlySet<string>,
  values: string[],
  isTicked: boolean,
): ReadonlySet<string> {
  const next = new Set(prev);
  for (const value of values) {
    if (isTicked) next.add(value);
    else next.delete(value);
  }
  return next;
}
