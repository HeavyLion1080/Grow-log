import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { tapLinkClass } from "@/app/tap-size";
import { db } from "@/db";
import { DECISION_NAMES } from "@/db/pheno-decisions";
import { phenoDecisions, phenoDecisionVoids, phenos, strains } from "@/db/schema";
import { desc, eq, getTableColumns, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { loadCornerCounts } from "@/app/settings/load-settings";
import { Suspense } from "react";
import { loadBatches } from "../../batches/batch-data";
import { loadBreeding } from "../../breeding/breeding-data";
import { EditTraits } from "../../breeding/breeding-forms";
import { lotName, lotStats, traitRows } from "../../breeding/crosses";
import { Family } from "../../breeding/family";
import { offspringOf } from "../../breeding/offspring-data";
import { plantCountLabel } from "../../batches/batch-count";
import { isCurrent } from "../../batches/batch-status";
import { isMarkedCut } from "../../batches/pop-numbers";
import { loadSownPhenos } from "../../batches/sown-phenos";
import { StageDay } from "../../batches/stage-day";
import { tagClass } from "../../batches/tag-class";
import { TestDatabaseProvider } from "../../batches/test-database";
import { loadFindings } from "../../plants/spot-data";
import { PlantNote, SpotNote } from "../../plants/spot-notes";
import { DecidePheno } from "../decide-form";
import { timeOf, timeText } from "../../strains/flower-time";
import { PhenoTime } from "../time-form";
import { isUnknownStart } from "../../batches/day-counter";
import { PhenoDetailsBlock } from "../details-form";
import { DecisionList } from "../decision-list";
import { isLetGo, phenoStatus } from "../pheno-status";
import { CornerChart } from "../corner-chart";
import { chartsOf, countedCorners, countsText, overall, scoredCount } from "../plant-chart";
import { batchesOfPheno, toProfile } from "../profile-data";
import { ProfileList } from "../profile-table";
import { CornerNumbers } from "../rank-list";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Everything on one pheno, over all its batches (T30): what it does, and if it's kept (T71, T72). */
async function PhenoDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requirePageAccess();
  if (!UUID.test(id)) notFound();
  const [[pheno], made, { batches, roomOptions, zoneNames }, sownPhenos, counts] = await Promise.all([
    db
      .select({
        id: phenos.id,
        number: phenos.number,
        isKeeper: phenos.isKeeper,
        isCut: phenos.isCut,
        sex: phenos.sex,
        traits: phenos.traits,
        typedCross: strains.cross,
        details: { tag: phenos.tag, source: phenos.source, sourceOn: phenos.sourceOn, sexSeenOn: phenos.sexSeenOn, seedLotId: phenos.seedLotId },
        strainId: strains.id,
        strainName: strains.name,
        breeder: strains.breeder,
        isAutoflower: strains.isAutoflower,
        ownTime: { flowerDaysMin: phenos.flowerDaysMin, flowerDaysMax: phenos.flowerDaysMax, flowerDaysFromSeed: phenos.flowerDaysFromSeed },
        strainTime: { flowerDaysMin: strains.flowerDaysMin, flowerDaysMax: strains.flowerDaysMax, flowerDaysFromSeed: strains.flowerDaysFromSeed },
      })
      .from(phenos)
      .innerJoin(strains, eq(phenos.strainId, strains.id))
      .where(eq(phenos.id, id)),
    db
      .select({ ...getTableColumns(phenoDecisions), isTakenBack: sql<boolean>`${phenoDecisionVoids.decisionId} IS NOT NULL` })
      .from(phenoDecisions)
      .leftJoin(phenoDecisionVoids, eq(phenoDecisionVoids.decisionId, phenoDecisions.id))
      .where(eq(phenoDecisions.phenoId, id))
      .orderBy(desc(phenoDecisions.createdAt)),
    loadBatches(),
    loadSownPhenos(),
    loadCornerCounts(),
  ]);
  if (!pheno) notFound();
  const found = await loadFindings({ batches, roomOptions });
  const onPlant = found.plants.filter((f) => f.phenoId === pheno.id);
  const inSpots = found.spots.filter((f) => f.phenoIds.includes(pheno.id));

  // Without the ones taken back (T256).
  const decisions = made.filter((d) => !d.isTakenBack);
  const latest = decisions.at(0)?.decision;
  const status = phenoStatus(pheno.isKeeper, latest);
  const isGone = isLetGo(status, latest && { latest, wasKeeper: decisions.some((d) => d.wasKeeper || d.decision === "keeper") });
  const own = batchesOfPheno(batches, pheno.id);
  const popped = own.find((b) => b.seedPopId && b.isPopsPheno)?.history.find((e) => e.type === "sown");
  // A plant in flower is left to finish, but a mother in flower is one to decide about.
  const growing = own.filter(
    (b) => isCurrent(b) && b.plantCount > 0 && (b.stage === "Clone" || b.stage === "Veg" || (b.isMother && (b.stage === "Flower" || b.stage === "Seedling"))),
  );
  const ownTime = timeOf(pheno.ownTime, pheno.isAutoflower);
  const strainTime = timeOf(pheno.strainTime, pheno.isAutoflower);
  // Its yield is against every pheno that was weighed the same way.
  const grown = [pheno.id, ...new Set(batches.map((b) => b.phenoId).filter((id) => id !== pheno.id))];
  const charts = chartsOf(grown.map((id) => batchesOfPheno(batches, id).map(toProfile)), { isWetFine: false, counts });
  const [chart] = charts;
  const breeding = await loadBreeding(batches);
  const lots = breeding.lots.filter((l) => l.strainId === pheno.strainId);
  const others = batches.some((b) => b.strainId === pheno.strainId && b.phenoId !== pheno.id && !b.isSplitUndone);

  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <section className="flex flex-col gap-2">
        <div>
          <h1 className="text-2xl font-semibold">
            {pheno.strainName} #{pheno.number}
          </h1>
          <p className="text-zinc-500">{pheno.breeder}</p>
        </div>
        <p className="flex flex-wrap gap-2">
          <span className={tagClass}>{DECISION_NAMES[status]}</span>
          {pheno.sex && <span className={tagClass}>{pheno.sex === "male" ? "Male" : "Female"}</span>}
          {isMarkedCut(pheno, sownPhenos.has(pheno.id)) && <span className={tagClass}>Outside cut</span>}
        </p>
        <PhenoDetailsBlock
          phenoId={pheno.id}
          sex={pheno.sex}
          details={pheno.details}
          lots={lots.map((l) => ({ id: l.id, name: lotName(l, lotStats(l, breeding.seedlings(l.id)).left) }))}
          // Only the pop that made it: another batch can be on it since a fix.
          poppedAt={popped && !isUnknownStart(popped) ? popped.occurredAt : undefined}
          histories={own.map((b) => b.history.filter((e) => e.type === "sown" || e.type === "flipped").map(({ type, occurredAt, isEstimated, notes }) => ({ type, occurredAt, isEstimated, notes })))}
        />
        {isGone && growing.length > 0 && (
          <div className="text-sm">
            <p className="text-amber-700 dark:text-amber-500">You no longer keep this pheno, but this is still growing:</p>
            <ul>
              {growing.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-x-2">
                  <Link href={`/batches/${b.id}`} className={tapLinkClass}>
                    {b.label}
                  </Link>
                  <span>
                    {[b.isMother && "Mother", b.stage, plantCountLabel(b.plantCount)].filter(Boolean).join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <DecidePheno phenoId={pheno.id} status={status} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{pheno.isAutoflower ? "Seed to harvest" : "Flowering time"}</h2>
        <p className="text-sm">
          {ownTime
            ? `Ready on ${timeText(ownTime)}, its own time.`
            : strainTime
              ? `Ready on ${timeText(strainTime)}, like the strain.`
              : "Not set, so its batches don't show an expected harvest date. Set it here, or for the whole strain with Edit on the Strains page."}
        </p>
        <PhenoTime
          phenoId={pheno.id}
          isAutoflower={pheno.isAutoflower}
          own={ownTime}
          histories={own.map((b) => b.history.filter((e) => ["sown", "flipped", "harvested", "frozen"].includes(e.type)).map(({ type, occurredAt, isEstimated, notes }) => ({ type, occurredAt, isEstimated, notes })))}
        />
      </section>

      {Object.keys(chart.scores).length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Chart</h2>
          <p className="text-sm">
            {overall(chart) === undefined ? "Nothing scored yet that counts in Overall" : `Overall ${overall(chart)}, ${scoredCount(chart)} of ${countedCorners(counts).length} scored`}. {countsText(counts)}
          </p>
          {chart.smells.length > 0 && <p className="text-sm wrap-anywhere">Smells like {chart.smells.join(", ")}</p>}
          <CornerChart charts={[{ name: `#${pheno.number}`, chart }]} />
          <CornerNumbers chart={chart} />
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Traits</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm empty:hidden">
          {traitRows(pheno.traits).flatMap(({ name, value }) => [
            <dt key={name}>{name}</dt>,
            <dd key={`${name} value`} className="font-medium wrap-anywhere">
              {value}
            </dd>,
          ])}
        </dl>
        <EditTraits key={JSON.stringify(pheno.traits)} phenoId={pheno.id} traits={pheno.traits} />
      </section>

      <Family
        phenoId={pheno.id}
        breeding={breeding}
        batches={batches}
        typedCross={pheno.typedCross}
        chartOf={(id) => charts[grown.indexOf(id)]}
        bred={offspringOf(breeding, batches, counts)}
      />

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">On average</h2>
        <ProfileList batches={own.map(toProfile)} />
        {own.length > 0 && others && (
          <p>
            <Link href={`/phenos/compare?strain=${pheno.strainId}&p=${pheno.id}`} className={tapLinkClass}>
              Compare with other phenos
            </Link>
          </p>
        )}
      </section>

      {(onPlant.length > 0 || inSpots.length > 0) && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Spot or plant?</h2>
          {onPlant.map((f) => <PlantNote key={f.what} finding={f} />)}
          {inSpots.map((f) => <SpotNote key={`${f.zoneId} ${f.what}`} finding={f} zone={zoneNames.get(f.zoneId) ?? "one zone"} nameOf={found.nameOf} />)}
        </section>
      )}

      {(made.length > 0 || pheno.isKeeper) && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Kept or dropped</h2>
          {pheno.isKeeper && latest !== "keeper" && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Marked as a keeper without a date or reason.</p>
          )}
          <DecisionList
            decisions={made.map(({ id, decision, wasKeeper, reason, notes, createdAt, isTakenBack }) => ({
              id,
              decision,
              isTakenBack,
              isLast: id === decisions.at(0)?.id && pheno.isKeeper === (decision === "keeper"),
              // It was a keeper, but no decision here says since when.
              isKeptBefore: wasKeeper && !isTakenBack && decisions[decisions.findIndex((d) => d.id === id) + 1]?.decision !== "keeper",
              reason,
              notes,
              createdAt,
            }))}
          />
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Batches</h2>
        {own.length === 0 ? (
          <p className="text-zinc-500">No batches yet.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {own.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-2">
                <Link href={`/batches/${b.id}`} className={tapLinkClass}>
                  {b.label}
                </Link>
                <span className="text-sm">
                  <StageDay stage={b.stage} startedAt={b.stageStartedAt} isEstimated={b.isStageStartEstimated} />
                </span>
                {b.isMother && <span className={tagClass}>Mother</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </TestDatabaseProvider>
  );
}

export default function PhenoPage({ params }: PageProps<"/phenos/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/strains">Strains</HomeAndBack>
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading pheno…</p>}>
        <PhenoDetail params={params} />
      </Suspense>
    </main>
  );
}
