"use client";

import { useState, useTransition } from "react";
import { orNoAnswer } from "@/app/save-form";
import { setSpot } from "./actions";
import { plantName, spotName, type Plant } from "./plants";

/**
 * Where a plant stands in its zone (T113): 3 by 3, drawn as the grower sees it walking into the room,
 * whichever way the table is turned, so the front is at the bottom.
 */
export function SpotGrid({ plant, zoneId, others }: { plant: Plant; zoneId: string; /** The other plants in the zone. */ others: Pick<Plant, "code" | "spot">[] }) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const pick = (spot: number | null) =>
    startTransition(async () => {
      setError((await orNoAnswer(() => setSpot(plant.id, plant.batchId, zoneId, spot), true)).error);
    });
  return (
    <div className="flex flex-col gap-2">
      <p className="text-center text-xs text-zinc-500">Back</p>
      <div role="group" aria-label="Spot in the zone" className="mx-auto grid w-full max-w-60 grid-cols-3 gap-2">
        {Array.from({ length: 9 }, (_, i) => i + 1).map((spot) => {
          const isHere = plant.spot === spot;
          const there = others.filter((o) => o.spot === spot);
          return (
            <button
              key={spot}
              type="button"
              disabled={pending}
              aria-pressed={isHere}
              aria-label={`${spotName(spot)}${there.length > 0 ? `, ${there.map((o) => plantName(o.code)).join(" and ")} is there` : ""}`}
              onClick={() => pick(isHere ? null : spot)}
              className={`flex aspect-square flex-col items-center justify-center rounded border text-sm disabled:opacity-50 ${isHere ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900" : "border-zinc-300 dark:border-zinc-700"}`}
            >
              {isHere && <span>{plant.code}</span>}
              {there.length > 0 && <span className="text-xs opacity-70">{there.map((o) => o.code).join(", ")}</span>}
            </button>
          );
        })}
      </div>
      <p className="text-center text-xs text-zinc-500">Front, the side nearest to you as you walk into the room</p>
      {error && !pending && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
