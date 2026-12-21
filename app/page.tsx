import { requirePageAccess } from "@/app/access/require-access";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { loadBatches } from "./batches/batch-data";
import { ForgetListView } from "./batches/list-link";
import { ReloadOnReturn } from "./reload-on-return";
import { AutoflowerAge, RootedTag, StageDay } from "./batches/stage-day";
import { stageGroups, type GroupName } from "./batches/stage-groups";
import { tagClass } from "./batches/tag-class";

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const sectionId = (name: GroupName) => name.toLowerCase().replaceAll(" ", "-");

async function Dashboard() {
  await connection();
  await requirePageAccess();

  const { batches, zoneNames } = await loadBatches();
  const { groups, driedCount } = stageGroups(batches);

  return (
    <div className="flex flex-col gap-8">
      {groups.length === 0 ? (
        <p className="text-zinc-500">
          Nothing growing right now.{" "}
          <Link href="/batches" className="underline">
            Add a batch
          </Link>
        </p>
      ) : (
        <nav aria-label="Stages" className="flex flex-wrap gap-x-4 gap-y-2">
          {groups.map((g) => (
            <a key={g.name} href={`#${sectionId(g.name)}`} className="underline">
              {g.name} {g.batches.length}
            </a>
          ))}
        </nav>
      )}

      {groups.some((g) => g.name === "Flower" || g.name === "Drying") && (
        <Link href="/weigh" className="self-start underline">
          Weigh harvest or dry weights
        </Link>
      )}

      {groups.map((g) => (
        <section key={g.name} id={sectionId(g.name)} className="flex scroll-mt-4 flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="text-lg font-medium">{g.name}</h2>
            <span className="text-sm text-zinc-500">
              {counted(g.batches.length, "batch", "batches")} ·{" "}
              {counted(g.plantCount, "plant", "plants")}
            </span>
          </div>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {g.batches.map((b) => (
              <li key={b.id} className="py-2">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <Link href={`/batches/${b.id}`} className="font-medium underline">
                    {b.strainName} #{b.phenoNumber}
                  </Link>
                  <span className="text-sm text-zinc-500">{b.label}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-sm">
                  <StageDay
                    stage={b.stage}
                    startedAt={b.stageStartedAt}
                    isEstimated={b.isStageStartEstimated}
                  />
                  {b.isRooted && <RootedTag rooted={b.rooted} isMother={b.isMother} />}
                  {b.isMother && <span className={tagClass}>Mother</span>}
                </div>
                {b.sown && (
                  <AutoflowerAge sownAt={b.sown.occurredAt} isEstimated={b.sown.isEstimated} />
                )}
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {counted(b.plantCount, "plant", "plants")} ·{" "}
                  {(b.zoneId && zoneNames.get(b.zoneId)) ?? "No zone yet"}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {driedCount > 0 && (
        <p className="text-sm text-zinc-500">
          {counted(driedCount, "dried batch is", "dried batches are")} on the{" "}
          <Link href="/batches" className="underline">
            Batches page
          </Link>
          .
        </p>
      )}
    </div>
  );
}

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <ForgetListView />
      <ReloadOnReturn />
      <h1 className="text-2xl font-semibold">Grow Log</h1>
      <nav aria-label="Pages" className="flex flex-wrap gap-x-4 gap-y-2">
        <Link href="/batches" className="underline">
          Batches
        </Link>
        <Link href="/rooms" className="underline">
          Rooms
        </Link>
        <Link href="/strains" className="underline">
          Strains
        </Link>
      </nav>
      <Suspense fallback={<p className="text-zinc-500">Loading batches…</p>}>
        <Dashboard />
      </Suspense>
    </main>
  );
}
