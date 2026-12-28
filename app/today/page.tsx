import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadBatches } from "../batches/batch-data";
import { TestDatabaseProvider } from "../batches/test-database";
import { tapLinkClass } from "../tap-size";
import { loadDueRuns } from "./load-due";
import { waitingOf } from "./waiting";
import { WaitingList } from "./waiting-list";
import { TodayList } from "./today-list";

async function Today() {
  await connection();
  await requirePageAccess();
  const { batches, roomOptions } = await loadBatches();
  const runs = await loadDueRuns(batches);
  // Also without a schedule: any batch can have a training or a problem (T27, T116).
  const waiting = <WaitingList items={waitingOf(batches)} rooms={roomOptions} />;
  if (runs.length === 0) {
    return (
      <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
        {waiting}
        <p>
          No run has a schedule yet. <Link href="/schedules" className={tapLinkClass}>Make a schedule</Link>, then pick it
          on the page of a <Link href="/runs" className={tapLinkClass}>run</Link>. What&apos;s due shows here each day.
        </p>
      </TestDatabaseProvider>
    );
  }
  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <TodayList runs={runs} rooms={roomOptions} />
      {waiting}
    </TestDatabaseProvider>
  );
}

export default function TodayPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/schedules">Schedules</HomeAndBack>
      <ReloadOnReturn />
      <h1 className="text-2xl font-semibold">Today</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading tasks…</p>}>
        <Today />
      </Suspense>
    </main>
  );
}
