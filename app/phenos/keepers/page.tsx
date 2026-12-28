import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadBatches, loadStrains } from "../../batches/batch-data";
import { chartsOf } from "../plant-chart";
import { batchesOfPheno, toProfile } from "../profile-data";
import { loadCornerCounts } from "../../settings/load-settings";
import { backupText, keptAlive } from "../kept-alive";
import { KeepersList } from "./keepers-list";

/** Only the phenos that are kept, over all strains (T309). */
async function Keepers() {
  await connection();
  await requirePageAccess();
  const [{ options }, { batches, roomOptions }, counts] = await Promise.all([loadStrains(), loadBatches(), loadCornerCounts()]);
  const roomOf = new Map(roomOptions.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, r.name] as const))));
  const all = options.flatMap((strain) =>
    strain.phenos.map((p) => ({ ...p, name: `${strain.name} #${p.number}`, breeder: strain.breeder, batches: batchesOfPheno(batches, p.id) })),
  );
  // Against every pheno, so a keeper's yield says how it does next to the ones that were dropped.
  const charts = chartsOf(all.map((p) => p.batches.map(toProfile)), { isWetFine: false, counts });
  const rows = all.flatMap((p, i) => {
    if (p.status !== "keeper" && p.status !== "candidate") return [];
    const { tag, warning } = keptAlive(p.id, batches);
    const backup = backupText(p.id, batches, roomOf);
    // An autoflower is never asked about, since its clones are as old as it is.
    const isLast = backup.isLast && tag !== undefined;
    return [
      {
        id: p.id,
        name: p.name,
        note: [p.breeder, tag && backup.text].filter(Boolean).join(" · "),
        isCandidate: p.status === "candidate",
        isMale: p.sex === "male",
        tags: [
          p.status === "candidate" && "Candidate",
          p.sex === "male" && "Male",
          p.batches.some((b) => b.herm) && "Herm",
          tag,
        ].filter((t) => t !== false && t !== undefined),
        warning: warning ?? (isLast ? "Down to one plant" : undefined),
        chart: charts[i],
      },
    ];
  });
  return <KeepersList rows={rows} counts={counts} />;
}

export default function KeepersPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <HomeAndBack href="/strains">Strains</HomeAndBack>
      <ReloadOnReturn />
      <h1 className="text-2xl font-semibold">Keepers</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading keepers…</p>}>
        <Keepers />
      </Suspense>
    </main>
  );
}
