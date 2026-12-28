import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AddButton, AddMenu } from "../add-menu";
import { tapLinkClass } from "../tap-size";
import { loadSchedules } from "./schedule-data";
import { ScheduleForm } from "./schedule-form";

/** The add form, with the schedules one can start as a copy of. */
async function NewSchedule() {
  await connection();
  await requirePageAccess();
  const schedules = await loadSchedules();
  return <ScheduleForm schedules={schedules.filter((s) => s.tasks.length > 0).map(({ id, name }) => ({ id, name }))} />;
}

async function ScheduleList() {
  await connection();
  await requirePageAccess();
  const schedules = await loadSchedules();
  return (
    <>
      {schedules.length === 0 ? (
        <>
          <p className="text-zinc-500">
            No schedules yet. A schedule is your list of tasks by day, e.g. &quot;Flower day 21: defoliate&quot; or &quot;Every day: check pH&quot;. Make it once and use it on every run.
          </p>
          <AddButton>Add schedule</AddButton>
        </>
      ) : (
        <ul className="flex flex-col gap-3">
          {schedules.map((s) => (
            <li key={s.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
              <Link href={`/schedules/${s.id}`} className={`${tapLinkClass} font-medium wrap-anywhere`}>
                {s.name}
              </Link>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {s.tasks.length} {s.tasks.length === 1 ? "task" : "tasks"}
                {s.runs.length > 0 && ` · used by ${s.runs.map((r) => r.name).join(", ")}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function SchedulesPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/runs">Runs</HomeAndBack>
      <ReloadOnReturn />
      <AddMenu
        title="Schedules"
        add="Add schedule"
        form={
          <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
            <NewSchedule />
          </Suspense>
        }
      >
        <Suspense fallback={<p className="text-zinc-500">Loading schedules…</p>}>
          <ScheduleList />
        </Suspense>
      </AddMenu>
    </main>
  );
}
