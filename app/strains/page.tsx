import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { ORIGIN_LABELS } from "@/db/origins";
import { phenos, strains } from "@/db/schema";
import { AddButton, AddMenu } from "../add-menu";
import { loadBatches } from "../batches/batch-data";
import { isPutAway, isCurrent } from "../batches/batch-status";
import { phenoMarks } from "../batches/form-pick-labels";
import { isMarkedCut, phenoNumbering } from "../batches/pop-numbers";
import { loadSownPhenos } from "../batches/sown-phenos";
import { timeOf, timeText } from "./flower-time";
import { hasMotherOf, lastHarvestOf } from "./strain-facts";
import { loadDecisions } from "../phenos/decision-data";
import { phenoStatus } from "../phenos/pheno-status";
import { LastHarvest } from "./last-harvest";
import { phenoBlocker } from "./pheno-use";
import { RemovePhenosForm } from "./remove-phenos-form";
import { TestDatabaseProvider } from "../batches/test-database";
import { AddPhenosForm } from "./add-phenos-form";
import { loadSettings } from "../settings/load-settings";
import { sexCounts } from "./pheno-sex";
import { EditPhenoSex } from "./edit-pheno-sex-form";
import { EditPhenoMarks } from "./edit-pheno-marks-form";
import { EditStrain } from "./edit-strain-form";
import { StrainForm } from "./strain-form";
import { StrainViewList } from "./strain-view-list";
import { tapLinkClass } from "../tap-size";

async function StrainList() {
  await connection();
  await requirePageAccess();

  const [allStrains, allPhenos, { batches: allBatches }, sownPhenos, settings, decided] = await Promise.all([
    db.select().from(strains).orderBy(asc(strains.name), asc(strains.breeder)),
    db.select().from(phenos).orderBy(asc(phenos.number)),
    // Like every page that shows batches, so the counts match (T99).
    loadBatches(),
    loadSownPhenos(),
    loadSettings(),
    loadDecisions(),
  ]);

  if (allStrains.length === 0) {
    return (
      <>
        <p className="text-zinc-500">No strains yet.</p>
        <AddButton>Add strain</AddButton>
      </>
    );
  }

  const statusOf = (p: { id: string; isKeeper: boolean }) => phenoStatus(p.isKeeper, decided.get(p.id)?.latest);
  const rows = allStrains.map((strain) => {
    const strainPhenos = allPhenos.filter((p) => p.strainId === strain.id);
    const strainBatches = allBatches.filter((b) => b.strainId === strain.id);
    // Growing or drying now, like on Home: dried batches are done (stageGroups).
    const growing = strainBatches.filter((b) => isCurrent(b) && !isPutAway(b.stage)).length;
    // The Batches page only filters by a strain it lists a batch of: current, split or archived,
    // not one from an undone split.
    const hasBatches = strainBatches.some((b) => !b.isSplitUndone);
    // Phenos that can be removed (T159). Any batch counts here, also from an undone split.
    const emptyPhenos = strainPhenos.map((p) => ({
      pheno: p,
      blocker: phenoBlocker({ ...p, isCandidate: statusOf(p) === "candidate", hasBatch: strainBatches.some((b) => b.phenoId === p.id) }),
    }));
    const hasMother = hasMotherOf(strainBatches);
    const lastHarvest = lastHarvestOf(strainBatches);
    const time = timeOf(strain, strain.isAutoflower);
    return {
      id: strain.id,
      name: strain.name,
      breeder: strain.breeder,
      cross: strain.cross,
      nicknames: strain.nicknames,
      isAutoflower: strain.isAutoflower,
      hasKeeper: strainPhenos.some((p) => p.isKeeper),
      growing,
      hasMother,
      lastHarvest,
      hasBatches,
      createdAt: strain.createdAt.getTime(),
      card: (
        <>
          <div className="flex items-baseline gap-2">
            <span className="font-medium">{strain.name}</span>
            <span className="text-sm text-zinc-500">{strain.breeder}</span>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {strain.origin
              ? `From ${ORIGIN_LABELS[strain.origin].toLowerCase()}`
              : "Origin not set"}
            {strain.isAutoflower && " · Autoflower"}
          </p>
          {time && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Ready on {timeText(time)}</p>
          )}
          {strain.cross && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{strain.cross}</p>
          )}
          {strain.nicknames.length > 0 && (
            <p className="text-sm text-zinc-600 wrap-anywhere dark:text-zinc-400">
              Also called {strain.nicknames.join(", ")}
            </p>
          )}
          {strainPhenos.length === 0 && <p className="text-sm text-zinc-600 dark:text-zinc-400">No phenos</p>}
          {/* Each one's page has what it does, over all its runs (T30). */}
          <p className="flex flex-wrap gap-x-4 text-sm">
            {strainPhenos.map((p) => (
              <Link key={p.id} href={`/phenos/${p.id}`} className={`${tapLinkClass} min-w-11`}>
                #{p.number}
                {phenoMarks({ ...p, status: statusOf(p), isOutsideCut: isMarkedCut(p, sownPhenos.has(p.id)) })}
              </Link>
            ))}
          </p>
          {strainPhenos.filter((p) => strainBatches.some((b) => b.phenoId === p.id)).length > 1 && (
            <p className="text-sm">
              <Link href={`/phenos/compare?strain=${strain.id}`} className={tapLinkClass}>
                Compare phenos
              </Link>
            </p>
          )}
          {strainPhenos.some((p) => p.sex) && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{sexCounts(strainPhenos)}</p>
          )}
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {growing > 0
              ? `${growing} ${growing === 1 ? "batch" : "batches"} growing or drying`
              : hasBatches
                ? "Nothing growing now"
                : "No batches"}
            {hasMother && (
              <>
                {" · "}
                {/* The same mothers as on the Batches page (T170). */}
                <Link href={`/batches?strain=${strain.id}&mothers=only`} className={tapLinkClass}>
                  has a mother
                </Link>
              </>
            )}
            {hasBatches && (
              <>
                {" · "}
                <Link href={`/batches?strain=${strain.id}`} className={tapLinkClass}>
                  See batches
                </Link>
              </>
            )}
          </p>
          {lastHarvest && (
            <LastHarvest at={lastHarvest.at} isEstimated={lastHarvest.isEstimated} />
          )}
          <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
            <EditStrain strain={strain} />
            <EditPhenoMarks
              strainId={strain.id}
              origin={strain.origin}
              phenos={strainPhenos.map((p) => ({
                id: p.id,
                number: p.number,
                status: statusOf(p),
                isCut: p.isCut,
                isSown: sownPhenos.has(p.id),
              }))}
            />
            <EditPhenoSex
              phenos={strainPhenos.map(({ id, number, sex }) => ({
                id,
                strainId: strain.id,
                number,
                sex,
                hasCurrentBatch: strainBatches.some((b) => b.phenoId === id && isCurrent(b)),
              }))}
              archivesMales={settings.archivesMales}
            />
          </TestDatabaseProvider>
          <AddPhenosForm
            strainId={strain.id}
            numbering={phenoNumbering(strain.origin, strainPhenos, sownPhenos)}
            asksForCuts={strain.origin !== "clone"}
            phenoIds={strainPhenos.map((p) => p.id)}
          >
            <RemovePhenosForm
              strainId={strain.id}
              phenos={emptyPhenos
                .filter((e) => !e.blocker)
                .map(({ pheno }) => ({ id: pheno.id, number: pheno.number }))}
              keepers={emptyPhenos.filter((e) => e.blocker === "keeper" || e.blocker === "candidate").map((e) => e.pheno.number)}
            />
          </AddPhenosForm>
        </>
      ),
    };
  });

  return <StrainViewList strains={rows} />;
}

export default function StrainsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      {/* E.g. a strain added on another phone (T201). */}
      <ReloadOnReturn />
      <Link href="/phenos/keepers" className={`${tapLinkClass} self-start`}>
        Keepers of all strains
      </Link>
      <AddMenu title="Strains" add="Add strain" form={<StrainForm />}>
        <Suspense fallback={<p className="text-zinc-500">Loading strains…</p>}>
          <StrainList />
        </Suspense>
      </AddMenu>
    </main>
  );
}
