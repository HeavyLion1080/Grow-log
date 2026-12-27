"use client";

import { useState } from "react";

export type Seed = { batchId: string; name: string };

/** The other seeds of the pop with no sprout date, to log together (T50). None start ticked. */
export function SproutedToo({ seeds }: { seeds: Seed[] }) {
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(new Set());
  const isAllTicked = seeds.every((s) => tickedIds.has(s.batchId));

  return (
    <fieldset className="flex flex-col gap-1 text-sm">
      <legend className="font-medium">Did others from this pop come up that day too?</legend>
      <button
        type="button"
        onClick={() => setTickedIds(new Set(isAllTicked ? [] : seeds.map((s) => s.batchId)))}
        className="min-h-11 self-start underline"
      >
        {isAllTicked ? "Untick" : "Tick"} all {seeds.length}
      </button>
      <div className="flex flex-wrap gap-x-5">
        {seeds.map((s) => (
          <label key={s.batchId} className="flex min-w-16 items-center gap-2 py-3">
            <input
              type="checkbox"
              name="alsoBatchId"
              value={s.batchId}
              checked={tickedIds.has(s.batchId)}
              onChange={(e) => {
                const next = new Set(tickedIds);
                if (e.target.checked) next.add(s.batchId);
                else next.delete(s.batchId);
                setTickedIds(next);
              }}
            />
            {s.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
