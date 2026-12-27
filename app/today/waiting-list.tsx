"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { FollowUp } from "../batches/follow-up-form";
import type { RoomOption } from "../batches/batch-form";
import { isDue, RESPONSE_DAYS } from "../batches/follow-ups";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { tapLinkClass } from "../tap-size";
import { groupWaiting, type WaitingGroup, type WaitingItem } from "./waiting";

/** Today's list of problems not dealt with and trainings waiting for a response (T27, T116). */
export function WaitingList({ items, rooms }: { items: WaitingItem[]; rooms: RoomOption[] }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const section = useRef<HTMLElement>(null);
  const isShown = today !== "" && items.length > 0;
  // Home's line links here, but the list isn't on the page yet when it opens.
  useEffect(() => {
    if (isShown && window.location.hash === "#waiting") section.current?.scrollIntoView();
  }, [isShown]);
  if (!today || items.length === 0) return null;
  const groups = groupWaiting(items, deviceTimeZone());
  const isEarly = (g: WaitingGroup) => !isDue(g.items[0], today, deviceTimeZone());
  const [problems, trainings] = [
    groups.filter((g) => g.items[0].kind === "problem"),
    groups.filter((g) => g.items[0].kind === "training"),
  ];
  const early = trainings.filter(isEarly);
  const list = (some: WaitingGroup[]) => (
    <ul className="flex flex-col gap-3">
      {some.map((g) => (
        <li key={g.key} className="flex flex-col gap-1 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <FollowUp items={g.items} rooms={rooms} />
          {g.items.length === 1 && (
            <Link href={`/batches/${g.items[0].batchId}`} className={`${tapLinkClass} self-start text-sm`}>
              {g.items[0].strainName} #{g.items[0].phenoNumber}, {g.items[0].label}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <section ref={section} id="waiting" className="flex scroll-mt-4 flex-col gap-4">
      {problems.length > 0 && (
        <>
          <h2 className="text-lg font-medium">Open problems</h2>
          {list(problems)}
        </>
      )}
      {trainings.length > early.length && (
        <>
          <h2 className="text-lg font-medium">How did they respond?</h2>
          {list(trainings.filter((g) => !isEarly(g)))}
        </>
      )}
      {early.length > 0 && (
        <details>
          <summary>
            Trained in the last {RESPONSE_DAYS} days ({early.length})
          </summary>
          <div className="mt-2">{list(early)}</div>
        </details>
      )}
    </section>
  );
}
