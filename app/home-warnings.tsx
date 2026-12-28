"use client";

import Link from "next/link";
import { deviceTimeZone, useToday } from "./batches/use-today";
import { Popup } from "./popup";
import { tapLinkClass } from "./tap-size";
import type { WaitingItem } from "./today/waiting";
import { warningBoxText, warningLines, type PollenRoom } from "./warning-lines";

const red = "text-red-700 dark:text-red-400";
const amber = "text-amber-700 dark:text-amber-500";

/** Home's warnings in one small box that opens them (T303). Nothing if there are none. */
export function HomeWarnings(props: { waiting: WaitingItem[]; pollen: PollenRoom[]; letGoCount: number }) {
  // Empty on the server, which doesn't know which day it is here. Until then the count isn't known.
  const today = useToday();
  if (!today) return null;
  const lines = warningLines(props, { today, timeZone: deviceTimeZone() });
  if (lines.length === 0) return null;
  return (
    <Popup
      title="Warnings"
      label={warningBoxText(lines, props.pollen)}
      className={`rounded border border-current px-3 py-1 text-left font-medium ${lines.some((l) => l.isRed) ? red : amber}`}
    >
      <ul className="flex flex-col gap-1">
        {lines.map((l) => (
          <li key={l.key}>
            <Link href={l.href} className={`${tapLinkClass} ${l.isRed ? `font-medium ${red}` : amber}`}>
              {l.text}
            </Link>
          </li>
        ))}
      </ul>
    </Popup>
  );
}
