import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeLink } from "@/app/home-link";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { ORIGIN_LABELS } from "@/db/origins";
import { phenos, strains } from "@/db/schema";
import { loadBatches } from "../batches/batch-data";
import { isCurrent } from "../batches/batch-status";
import { phenoMarks } from "../batches/form-pick-labels";
import { isMarkedCut, phenoNumbering } from "../batches/pop-numbers";
import { loadSownPhenos } from "../batches/sown-phenos";
import { hasMotherOf, lastHarvestOf } from "./strain-facts";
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

  const [allStrains, allPhenos, { batches: allBatches }, sownPhenos, settings] = await Promise.all([
    db.select().from(strains).orderBy(asc(strains.name), asc(strains.breeder)),
    db.select().from(phenos).orderBy(asc(phenos.number)),
    // Like every page that shows batches, so the counts match (T99).
    loadBatches(),
    loadSownPhenos(),
    loadSettings(),
  ]);

  if (allStrains.length === 0) {
    return <p className="text-zinc-500">No strains yet.</p>;
  }

  const rows = allStrains.map((strain) => {
    const strainPhenos = allPhenos.filter((p) => p.strainId === strain.id);
    const strainBatches = allBatches.filter((b) => b.strainId === strain.id);
    // Growing or drying now, like on Home: dried batches are done (stageGroups).
    const growing = strainBatches.filter((b) => isCurrent(b) && b.stage !== "Dried").length;
    // The Batches page only filters by a strain it lists a batch of: current, split or archived,
    // not one from an undone split.
    const hasBatches = strainBatches.some((b) => !b.isSplitUndone);
    // Phenos that can be removed (T159). Any batch counts here, also from an undone split.
    const emptyPhenos = strainPhenos.map((p) => ({
      pheno: p,
      blocker: phenoBlocker({ ...p, hasBatch: strainBatches.some((b) => b.phenoId === p.id) }),
    }));
    const hasMother = hasMotherOf(strainBatches);
    const lastHarvest = lastHarvestOf(strainBatches);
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
          {strain.cross && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{strain.cross}</p>
          )}
          {strain.nicknames.length > 0 && (
            <p className="text-sm text-zinc-600 wrap-anywhere dark:text-zinc-400">
              Also called {strain.nicknames.join(", ")}
            </p>
          )}
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {strainPhenos.length > 0
              ? strainPhenos.map((p) => `#${p.number}${phenoMarks({ ...p, isOutsideCut: isMarkedCut(p, sownPhenos.has(p.id)) })}`).join(", ")
              : "No phenos"}
          </p>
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
              phenos={strainPhenos.map(({ id, number, isKeeper, isCut }) => ({
                id,
                number,
                isKeeper,
                isCut,
                isSown: sownPhenos.has(id),
              }))}
            />
            <EditPhenoSex
              strainId={strain.id}
              phenos={strainPhenos.map(({ id, number, sex }) => ({
                id,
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
              keepers={emptyPhenos.filter((e) => e.blocker === "keeper").map((e) => e.pheno.number)}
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
      <h1 className="text-2xl font-semibold">Strains</h1>
      <StrainForm />
      <Suspense fallback={<p className="text-zinc-500">Loading strains…</p>}>
        <StrainList />
      </Suspense>
    </main>
  );
}
