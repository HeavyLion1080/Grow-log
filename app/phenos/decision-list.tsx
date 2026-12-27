"use client";

import { DECISION_NAMES, type Decision } from "@/db/pheno-decisions";
import { formatDay } from "../batches/format-day";
import { useToday } from "../batches/use-today";

export type DecisionRow = {
  id: string;
  decision: Decision;
  isKeptBefore: boolean;
  reason: string | null;
  notes: string | null;
  createdAt: Date;
};

/** Every time a pheno was picked or dropped, newest first, with the reason (T71). */
export function DecisionList({ decisions }: { decisions: DecisionRow[] }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  return (
    <ol className="flex flex-col gap-3">
      {decisions.map((d) => (
        <li key={d.id} className="border-l-2 border-zinc-300 pl-3 text-sm dark:border-zinc-700">
          <span className="font-medium">{DECISION_NAMES[d.decision]}</span>
          {today && ` · ${formatDay(d.createdAt)}`}
          {d.reason && ` · ${d.reason}`}
          {d.notes && <p className="whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">{d.notes}</p>}
          {d.isKeptBefore && <p className="text-zinc-500">It was a keeper before this, without a date or reason.</p>}
        </li>
      ))}
    </ol>
  );
}
