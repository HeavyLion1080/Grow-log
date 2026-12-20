"use client";

import type { ReactNode } from "react";
import { zoneName } from "../rooms/zone-names";
import type { RoomOption } from "./batch-form";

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
