import { requirePageAccess } from "@/app/access/require-access";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { loadBatches } from "./batches/batch-data";
import { ForgetListView } from "./batches/list-link";
import { ReloadOnReturn } from "./reload-on-return";
import { phenoNumbers } from "./batches/seed-pop";
import { AutoflowerAge, RootedTag, StageDay, StageDayRange } from "./batches/stage-day";
import { homeLines, stageGroups, type GroupName } from "./batches/stage-groups";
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
            {homeLines(g.batches).map((line) =>
              line.kind === "batch" ? (
                <li key={line.batch.id} className="py-2">
                  <BatchRow b={line.batch} zoneNames={zoneNames} />
                </li>
              ) : (
                // Keyed by the pop, so a reload on return keeps an opened one open.
                <li key={`pop-${line.seedPopId}`} className="py-2">
                  <PopLine batches={line.batches} zoneNames={zoneNames} />
                </li>
              ),
            )}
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

type HomeBatch = Awaited<ReturnType<typeof loadBatches>>["batches"][number];
type ZoneNames = Map<string, string>;

/** One batch on Home: its name, stage day and where it is. */
function BatchRow({ b, zoneNames }: { b: HomeBatch; zoneNames: ZoneNames }) {
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <Link href={`/batches/${b.id}`} className="font-medium underline">
          {b.strainName} #{b.phenoNumber}
        </Link>
        <span className="text-sm text-zinc-500">{b.label}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 text-sm">
        <StageDay stage={b.stage} startedAt={b.stageStartedAt} isEstimated={b.isStageStartEstimated} />
        {b.isRooted && <RootedTag rooted={b.rooted} isMother={b.isMother} />}
        {b.isMother && <span className={tagClass}>Mother</span>}
      </div>
      {b.sown && <AutoflowerAge sownAt={b.sown.occurredAt} isEstimated={b.sown.isEstimated} />}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {counted(b.plantCount, "plant", "plants")} ·{" "}
        {(b.zoneId && zoneNames.get(b.zoneId)) ?? "No zone yet"}
      </p>
    </>
  );
}

/** Where a pop's batches are: one zone, "in 3 zones", and how many have none yet. */
function popPlace(batches: HomeBatch[], zoneNames: ZoneNames): string {
  const zones = [...new Set(batches.flatMap((b) => (b.zoneId ? [b.zoneId] : [])))];
  const noZone = batches.length - batches.filter((b) => b.zoneId).length;
  const place =
    zones.length === 0
      ? "No zone yet"
      : zones.length === 1
        ? (zoneNames.get(zones[0]) ?? "1 zone")
        : `in ${zones.length} zones`;
  return zones.length > 0 && noZone > 0 ? `${place} · ${noZone} with no zone yet` : place;
}

/**
 * A seed pop's batches in one stage, folded into one line that opens to show each (T48). The
 * batch and plant totals above count each batch, as before.
 */
function PopLine({ batches, zoneNames }: { batches: HomeBatch[]; zoneNames: ZoneNames }) {
  // homeLines only folds 2 or more, so there's always a first.
  const [first] = batches;
  const isOneStrain = batches.every((b) => b.strainId === first.strainId);
  const range = phenoNumbers(batches);
  const plants = batches.reduce((sum, b) => sum + b.plantCount, 0);
  return (
    <details>
      <summary className="cursor-pointer">
        <span className="font-medium">{isOneStrain ? first.strainName : "Seed pop"}</span>
        <span className="text-sm text-zinc-500">
          {" "}
          · {range ? `${batches.length} phenos (#${range.first} to #${range.last})` : counted(batches.length, "batch", "batches")}
        </span>
        <span className="block text-sm">
          <StageDayRange
            stage={first.stage}
            starts={batches.map((b) => ({ startedAt: b.stageStartedAt, isEstimated: b.isStageStartEstimated }))}
          />
        </span>
        <span className="block text-sm text-zinc-600 dark:text-zinc-400">
          {counted(plants, "plant", "plants")} · {popPlace(batches, zoneNames)}
        </span>
      </summary>
      <ul className="mt-2 ml-3 divide-y divide-zinc-200 border-l-2 border-zinc-200 pl-3 dark:divide-zinc-800 dark:border-zinc-800">
        {/* By pheno number, the way a hunt is walked: #1, #2, #3. */}
        {batches.toSorted((a, b) => a.phenoNumber - b.phenoNumber).map((b) => (
          <li key={b.id} className="py-2">
            <BatchRow b={b} zoneNames={zoneNames} />
          </li>
        ))}
      </ul>
    </details>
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
