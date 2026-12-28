"use client";

import Link from "next/link";
import { batchCount } from "../batches/batch-count";
import { isDue } from "../batches/follow-ups";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { tapLinkClass } from "../tap-size";
import { groupWaiting, type WaitingItem } from "./waiting";

/**
 * Home's line in red, e.g. "1 training on 20 batches waiting for a response, 1 problem open". Counts
 * them like Today's list, the same one on the same day once. Nothing if there are none.
 */
export function WaitingLine({ items }: { items: WaitingItem[] }) {
  // Empty on the server, which doesn't know which day it is here.
  const today = useToday();
  if (!today) return null;
  const due = items.filter((i) => isDue(i, today, deviceTimeZone()));
  if (due.length === 0) return null;
  const count = (kind: WaitingItem["kind"]) => {
    const groups = groupWaiting(due.filter((i) => i.kind === kind), deviceTimeZone());
    if (groups.length === 0) return undefined;
    const on = new Set(groups.flatMap((g) => g.items.map((i) => i.batchId))).size;
    return `${groups.length} ${kind}${groups.length === 1 ? "" : "s"}${on > 1 ? ` on ${batchCount(on)}` : ""}`;
  };
  const [trainings, problems] = [count("training"), count("problem")];
  return (
    <p>
      <Link href="/today#waiting" className={`${tapLinkClass} font-medium text-red-700 dark:text-red-400`}>
        {[
          trainings && `${trainings} waiting for a response`,
          problems && `${problems} open`,
        ]
          .filter(Boolean)
          .join(", ")}
      </Link>
    </p>
  );
}
