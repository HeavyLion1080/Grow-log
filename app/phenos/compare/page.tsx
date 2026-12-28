import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { db } from "@/db";
import { DECISION_NAMES, type Decision } from "@/db/pheno-decisions";
import { phenos, strains } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadBatches } from "../../batches/batch-data";
import { loadDecisions } from "../decision-data";
import { phenoStatus } from "../pheno-status";
import { batchesOfPheno, toProfile } from "../profile-data";
import { CompareTable } from "../profile-table";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** More don't fit next to each other. */
const MOST = 4;

type Params = { strain?: string | string[]; p?: string | string[]; from?: string | string[] };

/** Phenos of one strain side by side (T30). What's picked is only in the link, never saved. */
async function Compare({ searchParams }: { searchParams: Promise<Params> }) {
  const { strain: strainId, p, from: askedFrom } = await searchParams;
  await connection();
  await requirePageAccess();
  if (typeof strainId !== "string" || !UUID.test(strainId)) notFound();
  const [[strain], all, { batches }, decided] = await Promise.all([
    db.select({ name: strains.name, breeder: strains.breeder }).from(strains).where(eq(strains.id, strainId)),
    db.select().from(phenos).where(eq(phenos.strainId, strainId)).orderBy(asc(phenos.number)),
    loadBatches(),
    loadDecisions(),
  ]);
  if (!strain) notFound();

  const markOf = (status: Decision) => (status === "undecided" ? "" : DECISION_NAMES[status]);
  const grown = all.flatMap(({ id, number, isKeeper }) => {
    const own = batchesOfPheno(batches, id);
    if (own.length === 0) return [];
    return [{ id, name: `#${number}`, mark: markOf(phenoStatus(isKeeper, decided.get(id)?.latest)), own }];
  });
  const asked = new Set([p ?? []].flat());
  const picked = grown.filter((g) => asked.has(g.id));

  // Averages over every run mix seed and clone, and other rooms and seasons (T255). A run needs two phenos in it.
  const everyBatch = grown.flatMap((g) => g.own);
  const runs = [...Map.groupBy(everyBatch.filter((b) => b.runId), (b) => b.runId!)]
    .filter(([, own]) => new Set(own.map((b) => b.phenoId)).size > 1)
    .map(([id, own]) => ({ id, name: own[0].runName ?? "Run" }));
  const hasClones = everyBatch.some((b) => b.isClone);
  const run = runs.find((r) => r.id === askedFrom);
  const from = run ? run.id : askedFrom === "clone" && hasClones ? "clone" : "";
  const counted = picked.map(({ own, ...g }) => ({
    ...g,
    batches: own.filter((b) => (run ? b.runId === run.id : from === "" || b.isClone)).map(toProfile),
  }));
  const compared = counted.filter((g) => g.batches.length > 0);
  const leftOut = counted.filter((g) => g.batches.length === 0).map((g) => g.name);

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Compare phenos</h1>
        <p className="text-zinc-500">
          {strain.name}, {strain.breeder}
        </p>
      </div>
      {picked.length > 1 && (
        <section className="flex flex-col gap-3">
          {compared.length > 1 && <CompareTable phenos={compared.slice(0, MOST)} />}
          {leftOut.length > 0 && (
            <p className="text-sm text-amber-700 dark:text-amber-500">
              {leftOut.join(", ")} {leftOut.length === 1 ? "has" : "have"} no batch {run ? `in ${run.name}` : "from clone"}
              {compared.length > 1 ? ", so not shown." : ", so there's nothing to compare. Pick other batches below."}
            </p>
          )}
          {compared.length > 1 && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {run ? `Only batches in ${run.name}.` : `${from === "clone" ? "Only batches from clone. " : ""}From different runs, so veg time, room and season can differ too.`}
            </p>
          )}
        </section>
      )}
      {/* A plain form: it only changes the link. Drawn anew for another pick, so the ticks follow it. */}
      <form key={[from, ...picked.map((g) => g.id)].join()} className="flex flex-col gap-3">
        <input type="hidden" name="strain" value={strainId} />
        <fieldset className="flex flex-wrap gap-x-6">
          <legend className="text-sm font-medium">Pick 2 to {MOST} phenos</legend>
          {grown.map((g) => (
            <label key={g.id} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="p" value={g.id} defaultChecked={asked.has(g.id)} />
              {g.name}
              {g.mark && <span className="text-sm text-zinc-500">{g.mark}</span>}
            </label>
          ))}
        </fieldset>
        {picked.length === 1 && asked.size > 0 && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Tick at least one more.</p>
        )}
        {(hasClones || runs.length > 0) && (
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Batches to compare</span>
            <select
              name="from"
              defaultValue={from}
              className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="">All of them</option>
              {hasClones && <option value="clone">Only from clone</option>}
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  Only {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {compared.length > MOST && (
          <p role="alert" className="text-sm text-amber-700 dark:text-amber-500">
            Only the first {MOST} are shown.
          </p>
        )}
        <button
          type="submit"
          className="self-start rounded bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Compare
        </button>
      </form>
    </>
  );
}

export default function ComparePage({ searchParams }: PageProps<"/phenos/compare">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/strains">Strains</HomeAndBack>
      <Suspense fallback={<p className="text-zinc-500">Loading phenos…</p>}>
        <Compare searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
