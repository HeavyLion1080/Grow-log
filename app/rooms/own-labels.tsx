"use client";

import { MAX_OWN_LABEL, ownLabelField, type SavedZone } from "./zone-labels";

/** The labels typed since the form opened, by spot. Kept above the boxes, which go while the rows are retyped. */
export type TypedLabels = Record<string, string>;

/** A box per zone to type the label that's on its tag (T64). Empty keeps the label from the grid. */
export function OwnLabels({ spots, zones, typed, onType }: {
  spots: string[];
  zones: SavedZone[];
  typed: TypedLabels;
  onType: (typed: TypedLabels) => void;
}) {
  const saved = new Map(zones.map((z) => [z.spot, z.label === z.spot ? "" : z.label]));
  const isUsed = zones.some((z) => !z.isHidden && z.label !== z.spot) || Object.values(typed).some(Boolean);
  return (
    <details open={isUsed || undefined}>
      <summary className="text-sm font-medium">Use your own zone labels</summary>
      <p className="mb-2 text-xs text-zinc-500">
        Type what&apos;s on the tag. Leave a box empty to keep its label. New labels show on past entries too.
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {spots.map((spot) => (
          <label key={spot} className="flex flex-col gap-1">
            <span className="text-sm">{spot}</span>
            <input
              name={ownLabelField(spot)}
              maxLength={MAX_OWN_LABEL}
              placeholder={spot}
              autoComplete="off"
              value={typed[spot] ?? saved.get(spot) ?? ""}
              onChange={(e) => onType({ ...typed, [spot]: e.target.value })}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                // On to the next box, so a whole bench can be typed without saving halfway.
                e.preventDefault();
                e.currentTarget.closest("label")?.nextElementSibling?.querySelector("input")?.focus();
              }}
              className="w-full min-w-0 rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </label>
        ))}
      </div>
    </details>
  );
}
