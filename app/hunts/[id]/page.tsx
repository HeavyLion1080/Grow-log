import { isPutAway } from "../../batches/batch-status";
import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { plantCountLabel } from "../../batches/batch-count";
import { loadBatches } from "../../batches/batch-data";
import { StageDay } from "../../batches/stage-day";
import { byDaysInStage, GROWING } from "../../batches/stage-groups";
import { tagClass } from "../../batches/tag-class";
import { TestDatabaseProvider } from "../../batches/test-database";
import { countsInRun, RunSummary } from "../../runs/run-summary";
import { tapLinkClass } from "../../tap-size";
import { HuntActions, type PickBatch } from "../hunt-batches";
import { questionPlants } from "../question-data";
import { backupsOf } from "../hunt-checks";
import { loadHunts } from "../hunt-data";
import { EditHunt } from "../hunt-form";
import { ThisWeek } from "./this-week";

type Batch = Awaited<ReturnType<typeof loadBatches>>["batches"][number];

/** Only what the forms show, so the page doesn't send every batch's history. */
const pick = (b: Batch): PickBatch => ({
  id: b.id,
  zoneId: b.zoneId,
  label: b.label,
  strainName: b.strainName,
  phenoNumber: b.phenoNumber,
  stage: b.stage,
  stageStartedAt: b.stageStartedAt,
  isStageStartEstimated: b.isStageStartEstimated,
  isMother: b.isMother,
  plantCount: b.plantCount,
});

/** Its plants are, or were, on their way to the chop, so a pheno without a backup can be lost. */
const isPastVeg = (b: Batch) => b.stage === "Flower" || b.stage === "Drying" || isPutAway(b.stage);

async function HuntDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requirePageAccess();
  const [hunts, { batches, roomOptions, zoneNames }] = await Promise.all([loadHunts(), loadBatches()]);
  const hunt = hunts.find((h) => h.id === id.toLowerCase());
  if (!hunt) notFound();

  const counting = batches.filter(countsInRun);
  const inHunt = counting.filter((b) => hunt.batchIds.has(b.id));
  const strains = [...new Set(inHunt.map((b) => b.strainName))].sort((a, b) => a.localeCompare(b));
  // No use for a backup of a male, of one that was let go, or of an autoflower: its clones are as old as it is.
  const needsBackup = (b: Batch) => !b.isAutoflower && b.sex !== "male" && b.phenoStatus !== "dropped";
  // The safest first: a mother, then what's in veg, then cuts that rooted.
  const safety = (b: Batch) => (b.isMother ? 0 : b.stage === "Veg" ? 1 : b.isRooted ? 2 : 3);
  const backups = (b: Batch) => backupsOf(b, counting).toSorted((x, y) => safety(x) - safety(y));
  const phenosAtRisk = Map.groupBy(inHunt.filter((b) => isPastVeg(b) && needsBackup(b)), (b) => b.phenoId);
  const missing = [...phenosAtRisk.values()].filter(([b]) => backups(b).length === 0).length;

  const backupLine = (b: Batch) => {
    if (b.stage === "Archived" || !needsBackup(b)) return null;
    const found = backups(b);
    if (found.length > 0) {
      return (
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          Backup:{" "}
          {found
            .slice(0, 2)
            .map((f) => {
              const what = f.isMother ? "mother" : f.stage === "Clone" ? "clone" : "in veg";
              const rooting = f.stage === "Clone" && !f.isMother && !f.isRooted ? ", not rooted yet" : "";
              return `${f.id === b.id ? "itself" : f.label} (${what}, ${plantCountLabel(f.plantCount)}${rooting})`;
            })
            .join(", ")}
          {found.length > 2 && ` and ${found.length - 2} more`}
        </span>
      );
    }
    const isMotherInFlower = counting.some((m) => m.phenoId === b.phenoId && m.isMother && m.stage === "Flower");
    return isPastVeg(b) ? (
      <span className="text-sm text-amber-700 dark:text-amber-500">
        No backup{isMotherInFlower && " (its mother is in flower)"}
      </span>
    ) : (
      <span className="text-sm text-zinc-500">No backup yet</span>
    );
  };

  const row = (b: Batch) => (
    <li key={b.id} className="flex flex-col py-2">
      <span>
        <Link href={`/batches/${b.id}`} className={tapLinkClass}>
          {b.strainName} #{b.phenoNumber}
        </Link>{" "}
        <span className="text-sm text-zinc-500">{b.label}</span>
      </span>
      <span className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-600 dark:text-zinc-400">
        <StageDay stage={b.stage} startedAt={b.stageStartedAt} isEstimated={b.isStageStartEstimated} />
        <span>{plantCountLabel(b.plantCount)}</span>
        {hunt.controlIds.has(b.id) && <span className={tagClass}>Control</span>}
        {b.isMother && <span className={tagClass}>Mother</span>}
        <span>{(b.zoneId && zoneNames.get(b.zoneId)) ?? "No zone yet"}</span>
      </span>
      {backupLine(b)}
    </li>
  );
  const done = inHunt.filter((b) => !GROWING.some((s) => s === b.stage) && b.stage !== undefined);

  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <section className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold wrap-anywhere">{hunt.name}</h1>
        <RunSummary batches={inHunt} />
        {strains.length > 1 && (
          <p className="text-sm text-amber-700 dark:text-amber-500">
            {strains.length} strains in this hunt: {strains.join(", ")}.
          </p>
        )}
        {missing > 0 && (
          <p className="text-sm text-amber-700 dark:text-amber-500">
            {missing} of {phenosAtRisk.size} {phenosAtRisk.size === 1 ? "pheno" : "phenos"} in flower or harvested{" "}
            {missing === 1 ? "has" : "have"} no backup.
          </p>
        )}
        <p className="flex flex-wrap gap-x-6">
          {inHunt.some((b) => b.plantCount > 0 && b.stage !== "Drying" && !isPutAway(b.stage) && b.stage !== "Archived") && (
            <Link href={`/hunts/${hunt.id}/score`} className={`${tapLinkClass} self-start font-medium`}>
              Score plants
            </Link>
          )}
          {inHunt.length > 1 && (
            <Link href={`/hunts/${hunt.id}/compare`} className={`${tapLinkClass} font-medium`}>
              Compare plants
            </Link>
          )}
        </p>
        <HuntActions
          huntId={hunt.id}
          canAdd={counting.filter((b) => !hunt.batchIds.has(b.id)).map(pick)}
          inHunt={inHunt.map(pick)}
          controlIds={inHunt.filter((b) => hunt.controlIds.has(b.id)).map((b) => b.id)}
          rooms={roomOptions}
        />
      </section>

      <ThisWeek
        huntId={hunt.id}
        plants={questionPlants(hunt, batches)}
        skipped={hunt.skipped}
        skippedOn={inHunt.flatMap((b) =>
          (hunt.skippedOn.get(b.id) ?? []).map((question) => ({ batchId: b.id, name: `${b.strainName} #${b.phenoNumber}, ${b.label}`, question })),
        )}
      />

      {[...GROWING, undefined].map((stage) => {
        const inStage = inHunt.filter((b) => b.stage === stage).toSorted(byDaysInStage);
        if (inStage.length === 0) return null;
        return (
          <section key={stage ?? "none"}>
            <h2 className="text-lg font-medium">{stage ?? "No stage yet"}</h2>
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{inStage.map(row)}</ul>
          </section>
        );
      })}
      {done.length > 0 && (
        <details>
          <summary>Dried or archived ({done.length})</summary>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{done.map(row)}</ul>
        </details>
      )}

      <EditHunt id={hunt.id} name={hunt.name} isEmpty={inHunt.length === 0} />
    </TestDatabaseProvider>
  );
}

export default function HuntPage({ params }: PageProps<"/hunts/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/hunts">Pheno hunts</HomeAndBack>
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading hunt…</p>}>
        <HuntDetail params={params} />
      </Suspense>
    </main>
  );
}
