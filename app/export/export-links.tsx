"use client";

import { deviceTimeZone, useToday } from "../batches/use-today";
import { tapLinkClass } from "../tap-size";

const FILES = [
  ["batches", "Batches", "every batch with its stage, zone and weights"],
  ["events", "Everything logged", "moves, notes, weights, scores, smoke reviews"],
  ["readings", "Readings", "of rooms and reservoirs"],
  ["decisions", "Pheno decisions", "keepers and drops, and why"],
] as const;

/** The grower's records as files (T321). */
export function ExportLinks() {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  return (
    <ul>
      {FILES.map(([file, name, about]) => (
        <li key={file}>
          {/* A plain link: it's a file, not a page. */}
          <a href={`/export/${file}${today ? `?timeZone=${encodeURIComponent(deviceTimeZone())}` : ""}`} download className={tapLinkClass}>
            {name}
          </a>{" "}
          <span className="text-sm text-zinc-600 dark:text-zinc-400">{about}</span>
        </li>
      ))}
    </ul>
  );
}
