import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { COUNTS_FROM, type CountsFrom } from "@/db/schedule-types";
import { tapLinkClass } from "../../tap-size";
import { loadSchedules } from "../schedule-data";
import { EditSchedule } from "../schedule-form";
import { AddTask, TaskRow } from "../task-form";

const HEADINGS: Record<CountsFrom, string> = { veg: "Veg", flower: "Flower", sown: "Since sown (autoflowers)", clone: "Clones", drying: "Drying", dried: "After dry done", harvest: "Before harvest" };

async function ScheduleDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requirePageAccess();
  const schedule = (await loadSchedules()).find((s) => s.id === id.toLowerCase());
  if (!schedule) notFound();
  const runNames = schedule.runs.map((r) => r.name);

  return (
    <>
      <section className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold wrap-anywhere">{schedule.name}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {schedule.runs.length === 0
            ? "Not on a run yet. Pick it on a run's page."
            : "Used by "}
          {schedule.runs.map((r, i) => (
            <span key={r.id}>
              {i > 0 && ", "}
              <Link href={`/runs/${r.id}`} className={tapLinkClass}>
                {r.name}
              </Link>
            </span>
          ))}
        </p>
      </section>
      {COUNTS_FROM.map((from) => {
        const tasks = schedule.tasks.filter((t) => t.countsFrom === from);
        // In the order they come up.
        if (from === "harvest") tasks.reverse();
        if (tasks.length === 0) return null;
        return (
          <section key={from}>
            <h2 className="text-lg font-medium">{HEADINGS[from]}</h2>
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {tasks.map(({ id, name, countsFrom, day, untilDay, everyDays, checkIn, training, onBatches }) => (
                <TaskRow
                  key={id}
                  scheduleId={schedule.id}
                  task={{ id, name, countsFrom, day, untilDay, everyDays, checkIn, training, onBatches }}
                  runNames={runNames}
                />
              ))}
            </ul>
          </section>
        );
      })}
      <AddTask scheduleId={schedule.id} runNames={runNames} />
      <EditSchedule id={schedule.id} name={schedule.name} isUsed={schedule.runs.length > 0} />
    </>
  );
}

export default function SchedulePage({ params }: PageProps<"/schedules/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/schedules">Schedules</HomeAndBack>
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading schedule…</p>}>
        <ScheduleDetail params={params} />
      </Suspense>
    </main>
  );
}
