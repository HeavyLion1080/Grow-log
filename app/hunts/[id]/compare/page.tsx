import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { DECISION_NAMES } from "@/db/pheno-decisions";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { loadCornerCounts } from "@/app/settings/load-settings";
import { Suspense } from "react";
import { loadBatches } from "../../../batches/batch-data";
import { chartsOf } from "../../../phenos/plant-chart";
import { toProfile } from "../../../phenos/profile-data";
import { RankList } from "../../../phenos/rank-list";
import { countsInRun } from "../../../runs/run-summary";
import { loadHunts } from "../../hunt-data";

/** A hunt's phenos from best to worst (T308), only by what their batches in the hunt did. */
async function Compare({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requirePageAccess();
  const [hunts, { batches }, counts] = await Promise.all([loadHunts(), loadBatches(), loadCornerCounts()]);
  const hunt = hunts.find((h) => h.id === id.toLowerCase());
  if (!hunt) notFound();
  const phenos = [...Map.groupBy(batches.filter((b) => countsInRun(b) && hunt.batchIds.has(b.id)), (b) => b.phenoId).values()];
  const charts = chartsOf(phenos.map((own) => own.map(toProfile)), { isWetFine: true, counts });

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Compare plants</h1>
        <p className="text-sm text-zinc-600 wrap-anywhere dark:text-zinc-400">{hunt.name}</p>
      </div>
      {phenos.length === 0 ? (
        <p className="text-zinc-500">No batches in this hunt yet.</p>
      ) : (
        <RankList
          counts={counts}
          rows={phenos.map((own, i) => {
            const [{ phenoId, strainName, phenoNumber, phenoStatus, sex }] = own;
            return {
              id: phenoId,
              name: `${strainName} #${phenoNumber}`,
              note: own.map((b) => b.label).join(", "),
              isMale: sex === "male",
              tags: [
                own.some((b) => hunt.controlIds.has(b.id)) && "Control",
                phenoStatus !== "undecided" && DECISION_NAMES[phenoStatus],
                sex === "male" && "Male",
                own.some((b) => b.herm) && "Herm",
              ].filter((t) => t !== false),
              chart: charts[i],
            };
          })}
        />
      )}
    </>
  );
}

async function Back({ params }: { params: Promise<{ id: string }> }) {
  return <HomeAndBack href={`/hunts/${(await params).id}`}>Back to the hunt</HomeAndBack>;
}

export default function ComparePage({ params }: PageProps<"/hunts/[id]/compare">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <Suspense>
        <Back params={params} />
      </Suspense>
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading plants…</p>}>
        <Compare params={params} />
      </Suspense>
    </main>
  );
}
