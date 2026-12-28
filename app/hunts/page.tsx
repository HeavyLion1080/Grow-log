import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AddButton, AddMenu } from "../add-menu";
import { loadBatches } from "../batches/batch-data";
import { countsInRun, RunSummary } from "../runs/run-summary";
import { tapLinkClass } from "../tap-size";
import { loadHunts } from "./hunt-data";
import { HuntForm } from "./hunt-form";

async function HuntList() {
  await connection();
  await requirePageAccess();
  const [hunts, { batches }] = await Promise.all([loadHunts(), loadBatches()]);
  if (hunts.length === 0) {
    return (
      <>
        <p className="text-zinc-500">
          No hunts yet. A hunt is the plants you compare to find the best one, from seeds or from cuts.
        </p>
        <AddButton>Add hunt</AddButton>
      </>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {hunts.map((hunt) => (
        <li key={hunt.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <Link href={`/hunts/${hunt.id}`} className={`${tapLinkClass} font-medium wrap-anywhere`}>
            {hunt.name}
          </Link>
          <RunSummary batches={batches.filter((b) => hunt.batchIds.has(b.id) && countsInRun(b))} />
        </li>
      ))}
    </ul>
  );
}

export default function HuntsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      <ReloadOnReturn />
      <AddMenu title="Pheno hunts" add="Add hunt" form={<HuntForm />}>
        <Suspense fallback={<p className="text-zinc-500">Loading hunts…</p>}>
          <HuntList />
        </Suspense>
      </AddMenu>
    </main>
  );
}
