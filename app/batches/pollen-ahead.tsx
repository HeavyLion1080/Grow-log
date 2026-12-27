"use client";

import { pollenWord, type PollenAhead } from "./pollen";
import type { ZoneBatch } from "./zone-use";

const NAMED = 3;

function names(list: ZoneBatch[]) {
  const named = list.slice(0, NAMED).map((b) => `${b.strainName} #${b.phenoNumber} ${b.label} (${pollenWord(b.pollen!)})`);
  return `${named.join(", ")}${list.length > NAMED ? ` and ${list.length - NAMED} more` : ""}`;
}

/** Said in Move and Move several before saving (T294). Never a block: a breeder may want it. */
export function PollenAheadNote({ found }: { found?: PollenAhead }) {
  if (!found) return null;
  const { roomName, coming, hasFlower, there } = found;
  return (
    <div className="flex flex-col gap-1 text-sm text-amber-700 dark:text-amber-500">
      {coming.length > 0 && (
        <p>
          {hasFlower ? `${roomName} has batches in flower now. ` : "You're also moving batches in flower. "}
          Pollen from {names(coming)} can seed them.
        </p>
      )}
      {there.length > 0 && (
        <p>
          {names(there)} {there.length === 1 ? "is" : "are"} in {roomName} now. Pollen can seed the batches in flower you move there.
        </p>
      )}
    </div>
  );
}
