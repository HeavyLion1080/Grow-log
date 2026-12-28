import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { loadBatches, loadStrains } from "../batches/batch-data";
import { formatCalendarDay } from "../batches/format-day";
import { TestDatabaseProvider } from "../batches/test-database";
import { tapLinkClass } from "../tap-size";
import { loadBreeding } from "./breeding-data";
import { AddSeeds, EditPollen } from "./breeding-forms";
import { crossName, pollenAmount, pollenFromOf } from "./crosses";
import { LotView } from "./lot-view";
import { MIN_OFFSPRING, rankParents } from "./offspring";
import { offspringOf } from "./offspring-data";
import { Since } from "./since";

/** Crosses, kept pollen, seeds and the parents that gave the most keepers (T118 to T123). */
async function Breeding() {
  await connection();
  await requirePageAccess();
  const [{ batches }, { allStrains }] = await Promise.all([loadBatches(), loadStrains()]);
  const breeding = await loadBreeding(batches);
  const { crosses, offspring } = offspringOf(breeding, batches);
  const parents = rankParents(crosses, offspring).filter((p) => p.offspring > 0);
  const nameOf = (id: string) => breeding.phenoById(id)?.name ?? "";
  const pollen = breeding.pollen.toSorted((a, b) => Number(b.left > 0) - Number(a.left > 0));
  return (
    <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Crosses</h2>
        {breeding.crosses.length === 0 && (
          <p className="text-zinc-500">No crosses yet. Open the mother&apos;s batch, tap Log event, then Pollinated.</p>
        )}
        <ul className="flex flex-col gap-3">
          {breeding.crosses.map((c) => (
            <li key={c.id} className="flex flex-col text-sm">
              <Link href={`/breeding/${c.id}`} className={`${tapLinkClass} font-medium wrap-anywhere`}>
                {crossName(nameOf(c.motherPhenoId), c.fatherPhenoId ? nameOf(c.fatherPhenoId) : (c.fatherName ?? undefined))}
              </Link>
              <span className="text-zinc-600 dark:text-zinc-400">
                <Since what="Pollinated" at={c.at} isEstimated={c.isEstimated} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Pollen</h2>
        {pollen.length === 0 && <p className="text-zinc-500">None kept. Open the male&apos;s batch, tap Log event, then Pollen collected.</p>}
        {pollen.map((p) => (
          <div key={p.id} className="flex flex-col gap-1 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
            <Link href={`/phenos/${p.phenoId}`} className={`${tapLinkClass} font-medium wrap-anywhere`}>
              {p.name}
            </Link>
            <p>
              {p.goneOn ? `Gone since ${formatCalendarDay(p.goneOn)}` : `${pollenAmount(p.left, p.unit)} left of ${pollenAmount(p.amount, p.unit)}`}
              {p.keptWhere && !p.goneOn ? `, in ${p.keptWhere}` : ""}
            </p>
            <p className="text-zinc-600 dark:text-zinc-400">
              <Since what="Collected" at={p.at} isEstimated={p.isEstimated} />
            </p>
            <EditPollen pollen={p} />
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Seeds</h2>
        {breeding.lots.length === 0 && <p className="text-zinc-500">None yet. Add a cross&apos;s seeds on its page, or bought ones here.</p>}
        {breeding.lots.map((lot) => {
          const cross = lot.crossId ? breeding.crossById(lot.crossId) : undefined;
          const from = cross && pollenFromOf(cross, breeding.phenoById);
          return <LotView key={lot.id} lot={lot} popped={breeding.seedlings(lot.id)} isFeminized={cross ? (from ? from === "female" : null) : lot.isFeminized} crossHref={cross && `/breeding/${cross.id}`} />;
        })}
        <AddSeeds strains={allStrains.map(({ id, name, breeder }) => ({ id, name, breeder }))} />
      </section>

      {parents.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Parents</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            By the share of their offspring you kept, not how many. A parent is ranked once {MIN_OFFSPRING} of its offspring were grown.
          </p>
          <ol className="flex flex-col gap-2 text-sm">
            {parents.map((p) => (
              <li key={p.id} className="flex flex-col">
                <Link href={`/phenos/${p.id}`} className={`${tapLinkClass} font-medium wrap-anywhere`}>
                  {nameOf(p.id)}
                </Link>
                <span>
                  {p.keepers} {p.keepers === 1 ? "keeper" : "keepers"} out of {p.offspring} offspring{p.share === undefined ? ", too few to rank" : `, ${p.share}%`} · {p.crosses} {p.crosses === 1 ? "cross" : "crosses"}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </TestDatabaseProvider>
  );
}

export default function BreedingPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      <ReloadOnReturn />
      <h1 className="text-2xl font-semibold">Breeding</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading crosses…</p>}>
        <Breeding />
      </Suspense>
    </main>
  );
}
