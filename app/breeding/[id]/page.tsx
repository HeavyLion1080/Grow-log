import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { loadCornerCounts } from "@/app/settings/load-settings";
import { DECISION_NAMES } from "@/db/pheno-decisions";
import { loadBatches, loadStrains } from "../../batches/batch-data";
import { TestDatabaseProvider } from "../../batches/test-database";
import { CORNER_NAMES } from "../../phenos/plant-chart";
import { RankList } from "../../phenos/rank-list";
import { tapLinkClass } from "../../tap-size";
import { loadBreeding } from "../breeding-data";
import { AddSeeds, EditCross } from "../breeding-forms";
import { crossName, pollenAmount, pollenFromOf, relation, seedsText } from "../crosses";
import { LotView } from "../lot-view";
import { spread } from "../offspring";
import { offspringOf } from "../offspring-data";
import { Since } from "../since";

/** One cross (T118): its parents, its seeds (T120) and its offspring next to each other (T123). */
async function CrossDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requirePageAccess();
  const [{ batches }, { allStrains }, counts] = await Promise.all([loadBatches(), loadStrains(), loadCornerCounts()]);
  const breeding = await loadBreeding(batches);
  const cross = breeding.crossById(id.toLowerCase());
  if (!cross) notFound();
  const mother = breeding.phenoById(cross.motherPhenoId)!;
  const father = cross.fatherPhenoId ? breeding.phenoById(cross.fatherPhenoId) : undefined;
  const from = pollenFromOf(cross, breeding.phenoById);
  const pollen = breeding.pollen.find((p) => p.id === cross.pollenId);
  const related = relation(mother.id, father?.id, breeding);
  const lots = breeding.lots.filter((l) => l.crossId === cross.id);
  const grown = offspringOf(breeding, batches, counts).offspring.filter((o) => o.crossId === cross.id);
  const judged = grown.filter((o) => o.isGrown);
  const keepers = judged.filter((o) => o.status === "keeper").length;
  const strainOf = (strainId: string) => allStrains.find((s) => s.id === strainId);
  const [motherStrain, fatherStrain] = [strainOf(mother.strainId), father && strainOf(father.strainId)];
  const fatherText = father ? undefined : (cross.fatherName ?? (cross.fatherKind === "several" ? "One of several males" : "Not known"));
  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <section className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold wrap-anywhere">{crossName(mother.name, father?.name ?? cross.fatherName ?? undefined)}</h1>
        <p className="text-sm">
          <Since what="Pollinated" at={cross.at} isEstimated={cross.isEstimated} />. Seeds are mostly ready 4 to 6 weeks after.
        </p>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 text-sm">
          <dt>Mother</dt>
          <dd>
            <Link href={`/phenos/${mother.id}`} className={tapLinkClass}>{mother.name}</Link>
          </dd>
          <dt>Her batch</dt>
          <dd>
            <Link href={`/batches/${cross.batchId}`} className={tapLinkClass}>{cross.batchLabel}</Link>
          </dd>
          <dt>Father</dt>
          <dd>{father ? <Link href={`/phenos/${father.id}`} className={tapLinkClass}>{father.name}</Link> : fatherText}</dd>
        </dl>
        <ul className="flex flex-col gap-1 text-sm">
          {related && <li>{related}.</li>}
          <li>{seedsText(from)}.</li>
          {pollen && <li>From pollen that was kept{cross.pollenUsed ? `, ${pollenAmount(cross.pollenUsed, pollen.unit)} used` : ""}.</li>}
          <li>{cross.isWhole ? "The whole plant was pollinated" : "Only some branches were pollinated"}. {cross.countsInAverages ? "Its weights and smoke reviews still count for the pheno." : "Its weights and smoke reviews stay out of the pheno's averages."}</li>
          {cross.notes && <li className="whitespace-pre-wrap wrap-anywhere">{cross.notes}</li>}
        </ul>
        <EditCross
          cross={{ ...cross, fatherPhenoId: cross.fatherKind === "pheno" ? (cross.fatherPhenoId ?? null) : null }}
          choices={{ phenoId: mother.id, phenos: breeding.phenos.map(({ id, name, sex }) => ({ id, name, sex })), pollen: breeding.pollen }}
        />
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Wrong day, or never happened? Use Fix a mistake on her batch.</p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Seeds</h2>
        {lots.map((lot) => <LotView key={lot.id} lot={lot} popped={breeding.seedlings(lot.id)} isFeminized={from ? from === "female" : null} />)}
        <AddSeeds
          cross={{
            id: cross.id,
            name: crossName(motherStrain?.name ?? mother.name, fatherStrain?.name ?? cross.fatherName ?? undefined),
            parents: crossName(mother.name, father?.name ?? cross.fatherName ?? undefined),
            // One autoflower parent gives plants that still need a flip, for the most part.
            isAutoflower: Boolean(motherStrain?.isAutoflower && fatherStrain?.isAutoflower),
          }}
          strains={allStrains.map(({ id, name, breeder }) => ({ id, name, breeder }))}
        />
      </section>

      {grown.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Offspring</h2>
          <p className="text-sm">
            {keepers} {keepers === 1 ? "keeper" : "keepers"} out of {judged.length} grown to harvest or decided on{grown.length > judged.length && `, ${grown.length - judged.length} still growing`}.
          </p>
          {spread(grown).length > 0 && (
            <div className="text-sm">
              <p className="font-medium">How much they differ, the widest first</p>
              <ul>
                {spread(grown).map((s) => (
                  <li key={s.corner}>
                    {CORNER_NAMES[s.corner]}: {s.low === s.high ? s.low : `${s.low} to ${s.high}`}, {s.average} on average of {s.scored}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <RankList
            counts={counts}
            rows={grown.map((o) => {
              const p = breeding.phenoById(o.id)!;
              return { id: o.id, name: p.name, isMale: p.sex === "male", tags: [o.status !== "undecided" && DECISION_NAMES[o.status], p.sex === "male" && "Male"].filter((t) => t !== false), chart: o.chart };
            })}
          />
        </section>
      )}
    </TestDatabaseProvider>
  );
}

export default function CrossPage({ params }: PageProps<"/breeding/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/breeding">Breeding</HomeAndBack>
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading cross…</p>}>
        <CrossDetail params={params} />
      </Suspense>
    </main>
  );
}
