"use client";

import Link from "next/link";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { dueChores, type Chore } from "../chores/chores";
import { dueOn, type LoadedProgram, withNext } from "../programs/programs";
import { tapLinkClass } from "../tap-size";
import { dueItems, type DueBatch, type DueRun } from "./due-tasks";

/** Home's line on what's due, e.g. "3 tasks due today, 1 late". Nothing without schedules, programs and chores. */
export function DueLine({ runs, programs, chores }: { runs: DueRun<DueBatch>[]; programs: LoadedProgram[]; chores: Chore[] }) {
  // Empty on the server, which doesn't know which day it is here.
  const today = useToday();
  if (!today || (runs.length === 0 && programs.length === 0 && chores.length === 0)) return null;
  const items = runs.flatMap((run) => dueItems(run, { today, timeZone: deviceTimeZone() }));
  const turns = programs.flatMap((p) => dueOn(withNext(p, { today, timeZone: deviceTimeZone() }), deviceTimeZone()) ?? []).concat(dueChores(chores, today).due.map((c) => c.day));
  const due = items.filter((i) => i.status === "due").length + turns.filter((d) => d === today).length;
  const late = items.filter((i) => i.status === "overdue").length + turns.filter((d) => d < today).length;
  const text = [
    due > 0 && `${due} ${due === 1 ? "task" : "tasks"} due today`,
    late > 0 && `${late} ${due === 0 ? (late === 1 ? "task " : "tasks ") : ""}late`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <p>
      <Link href="/today" className={`${tapLinkClass} font-medium ${late > 0 ? "text-amber-700 dark:text-amber-500" : ""}`}>
        {text || "No tasks left today"}
      </Link>
    </p>
  );
}
