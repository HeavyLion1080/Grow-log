import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadBatches } from "../batches/batch-data";
import { TestDatabaseProvider } from "../batches/test-database";
import { loadChores } from "../chores/chore-data";
import { loadHunts } from "../hunts/hunt-data";
import { questionPlants } from "../hunts/question-data";
import { loadPhotos } from "../photos/photo-data";
import { hasPhotos } from "../photos/storage";
import { WaitingPhotos } from "../photos/waiting-note";
import { WeekPhotosDue } from "../photos/week-lines";
import { loadCornerCounts, loadSettings } from "../settings/load-settings";
import { tapLinkClass } from "../tap-size";
import { loadTablePrograms } from "../programs/load-table-programs";
import { HuntLines } from "./hunt-lines";
import { loadDueRuns } from "./load-due";
import { isCurrent } from "../batches/batch-status";
import { smokeDue } from "./smoke-due";
import { SmokeLines } from "./smoke-lines";
import { waitingOf } from "./waiting";
import { WaitingList } from "./waiting-list";
import { TodayList } from "./today-list";

async function Today() {
  await connection();
  await requirePageAccess();
  const { batches, roomOptions } = await loadBatches();
  const [runs, programs, chores, hunts, counts] = await Promise.all([loadDueRuns(batches), loadTablePrograms(batches, roomOptions), loadChores(), loadHunts(), loadCornerCounts()]);
  // A batch in flower asks for a photo each week (T32), if the grower wants that.
  const inFlower = hasPhotos() && (await loadSettings()).asksForPhotos ? batches.filter((b) => isCurrent(b) && b.stage === "Flower" && !b.splitInto && b.plantCount > 0) : [];
  const photos = await loadPhotos(inFlower, (id) => batches.find((b) => b.id === id));
  const tables = new Map(roomOptions.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, { tableId: t.id, name: `${r.name} · ${t.name}` }] as const))));
  // Also without a schedule: any batch can have a training or a problem (T27, T116).
  const waiting = (
    <>
      <WaitingList items={waitingOf(batches)} rooms={roomOptions} />
      <HuntLines hunts={hunts.map((h) => ({ id: h.id, name: h.name, plants: questionPlants(h, batches) }))} />
      <WeekPhotosDue
        batches={inFlower.map((b) => ({
          id: b.id,
          name: `${b.strainName} #${b.phenoNumber}`,
          label: b.label,
          place: b.zoneId ? tables.get(b.zoneId) : undefined,
          events: b.history.map(({ type, occurredAt, isEstimated, notes }) => ({ type, occurredAt, isEstimated, notes })),
          photoTimes: (photos.get(b.id) ?? []).map((p) => p.takenAt),
        }))}
      />
      <WaitingPhotos />
      <SmokeLines due={smokeDue(batches, counts)} />
    </>
  );
  if (runs.length === 0 && programs.length === 0 && chores.length === 0) {
    return (
      <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
        {waiting}
        <p>
          No run has a schedule yet. <Link href="/schedules" className={tapLinkClass}>Make a schedule</Link>, then pick it
          on the page of a <Link href="/runs" className={tapLinkClass}>run</Link>. For feeding and sprays, make a{" "}
          <Link href="/programs" className={tapLinkClass}>program</Link> and put it on a table. For a job a room repeats, add a chore on its page. What&apos;s due shows here each day.
        </p>
      </TestDatabaseProvider>
    );
  }
  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <TodayList runs={runs} programs={programs} chores={chores} rooms={roomOptions} />
      {waiting}
    </TestDatabaseProvider>
  );
}

export default function TodayPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/schedules">Schedules</HomeAndBack>
      <ReloadOnReturn />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Today</h1>
        <Link href="/programs" className={`${tapLinkClass} self-start text-sm`}>
          Feeding and IPM programs
        </Link>
      </div>
      <Suspense fallback={<p className="text-zinc-500">Loading tasks…</p>}>
        <Today />
      </Suspense>
    </main>
  );
}
