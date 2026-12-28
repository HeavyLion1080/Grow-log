import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { asc } from "drizzle-orm";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { runs } from "@/db/schema";
import { AddButton, AddMenu } from "../add-menu";
import { loadBatches } from "../batches/batch-data";
import { tapLinkClass } from "../tap-size";
import { isFinished } from "./run-checks";
import { RunForm } from "./run-form";
import { countsInRun, RunSummary } from "./run-summary";

async function RunList() {
  await connection();
  await requirePageAccess();
  const [allRuns, { batches }] = await Promise.all([
    db.select().from(runs).orderBy(asc(runs.createdAt), asc(runs.name)),
    loadBatches(),
  ]);
  if (allRuns.length === 0) {
    return (
      <>
        <p className="text-zinc-500">
          No runs yet. A run is everything that goes into flower together, so you can flip it all at once.
        </p>
        <AddButton>Add run</AddButton>
      </>
    );
  }
  // Newest first, since that's the one being worked on.
  const list = allRuns
    .map((run) => ({ ...run, batches: batches.filter((b) => b.runId === run.id && countsInRun(b)) }))
    .reverse();
  const going = list.filter((r) => !isFinished(r.batches));
  const finished = list.filter((r) => isFinished(r.batches));
  const rows = (some: typeof list) => (
    <ul className="flex flex-col gap-3">
      {some.map((run) => (
        <li key={run.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <Link href={`/runs/${run.id}`} className={`${tapLinkClass} font-medium wrap-anywhere`}>
            {run.name}
          </Link>
          <RunSummary batches={run.batches} />
        </li>
      ))}
    </ul>
  );
  return (
    <>
      {rows(going)}
      {finished.length > 0 && (
        <details>
          <summary>Finished ({finished.length})</summary>
          {rows(finished)}
        </details>
      )}
    </>
  );
}

export default function RunsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      <ReloadOnReturn />
      <AddMenu title="Runs" add="Add run" form={<RunForm />}>
        <Suspense fallback={<p className="text-zinc-500">Loading runs…</p>}>
          <RunList />
        </Suspense>
      </AddMenu>
      <p>
        <Link href="/schedules" className={tapLinkClass}>
          Schedules
        </Link>
      </p>
    </main>
  );
}
