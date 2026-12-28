import Link from "next/link";
import type { ReactNode } from "react";
import type { loadBatches } from "../batches/batch-data";
import { keptAlive } from "../phenos/kept-alive";
import { type Chart, overall } from "../phenos/plant-chart";
import { tapLinkClass } from "../tap-size";
import type { Breeding } from "./breeding-data";
import { crossName, relation } from "./crosses";
import { passesOn } from "./offspring";
import type { offspringOf } from "./offspring-data";

type Props = {
  phenoId: string;
  breeding: Breeding;
  batches: Awaited<ReturnType<typeof loadBatches>>["batches"];
  /** The strain's cross as it was typed, for one whose seeds aren't in the app. */
  typedCross: string | null;
  chartOf: (phenoId: string) => Chart | undefined;
  bred: ReturnType<typeof offspringOf>;
};

/** A pheno's mother, father, siblings and offspring (T122), and what it passes on (T125). Two generations, and each one opens the next. */
export function Family({ phenoId, breeding, batches, typedCross, chartOf, bred }: Props) {
  const parents = breeding.parents(phenoId);
  const cross = parents && breeding.crossById(parents.crossId);
  const siblings = parents ? breeding.lots.filter((l) => l.crossId === parents.crossId).flatMap((l) => breeding.phenosOf(l.id)).filter((p) => p.id !== phenoId) : [];
  const asParent = breeding.crosses.filter((c) => c.motherPhenoId === phenoId || c.fatherPhenoId === phenoId);
  const passed = passesOn(phenoId, bred.crosses, bred.offspring);
  if (!parents && !typedCross && asParent.length === 0) return null;

  const nameOf = (id: string | undefined) => (id ? breeding.phenoById(id)?.name : undefined);
  /** Still there to cross again: a plant or a clone, or pollen. */
  const around = (id: string) => {
    const pollen = breeding.pollen.some((p) => p.phenoId === id && p.left > 0);
    const { tag, warning } = keptAlive(id, batches);
    return [tag ?? warning, pollen && "Pollen kept"].filter(Boolean).join(", ");
  };
  const parent = (label: string, id: string | undefined, otherwise: string): ReactNode => {
    const own = id ? breeding.parents(id) : undefined;
    const chart = id ? chartOf(id) : undefined;
    const score = chart && overall(chart);
    return (
      <li className="flex flex-col">
        <span>
          {label}: {id ? <Link href={`/phenos/${id}`} className={`${tapLinkClass} font-medium`}>{nameOf(id)}</Link> : otherwise}
        </span>
        {id && (
          <span className="text-zinc-600 dark:text-zinc-400">
            {[around(id), score !== undefined && `Overall ${score}`, chart && chart.smells.length > 0 && `Smells like ${chart.smells.join(", ")}`].filter(Boolean).join(" · ")}
          </span>
        )}
        {own && <span className="text-zinc-600 dark:text-zinc-400">Out of {crossName(nameOf(own.mother) ?? "unknown", nameOf(own.father))}</span>}
      </li>
    );
  };
  return (
    <section className="flex flex-col gap-3 text-sm">
      <h2 className="text-lg font-medium">Family</h2>
      {parents && cross ? (
        <>
          <ul className="flex flex-col gap-2">
            {parent("Mother", parents.mother, "Not known")}
            {parent("Father", parents.father, cross.fatherName ?? (cross.fatherKind === "several" ? "One of several males" : "Not known"))}
          </ul>
          <p>
            {parents.father && relation(parents.mother!, parents.father, breeding)}{" "}
            <Link href={`/breeding/${cross.id}`} className={tapLinkClass}>The cross</Link>
          </p>
          {siblings.length > 0 && (
            <details>
              <summary>Siblings ({siblings.length})</summary>
              <PhenoLinks phenos={siblings} />
            </details>
          )}
        </>
      ) : (
        typedCross && <p>{typedCross}, as typed on the strain.</p>
      )}
      {asParent.map((c) => {
        const other = c.motherPhenoId === phenoId ? (c.fatherPhenoId === phenoId ? "itself" : (nameOf(c.fatherPhenoId) ?? c.fatherName ?? "an unknown father")) : nameOf(c.motherPhenoId);
        const offspring = breeding.lots.filter((l) => l.crossId === c.id).flatMap((l) => breeding.phenosOf(l.id));
        return (
          <div key={c.id}>
            <p>
              <Link href={`/breeding/${c.id}`} className={tapLinkClass}>
                {c.motherPhenoId === phenoId ? "Mother" : "Father"} of the cross with {other}
              </Link>
            </p>
            {offspring.length > 0 && (
              <details>
                <summary>Offspring ({offspring.length})</summary>
                <PhenoLinks phenos={offspring} />
              </details>
            )}
          </div>
        );
      })}
      {passed.length > 0 && (
        <div>
          <p className="font-medium">It may pass on</p>
          <ul>
            {passed.map((p) => (
              <li key={p.corner}>{p.text}</li>
            ))}
          </ul>
          <p className="text-zinc-600 dark:text-zinc-400">From your own scores. Rooms and runs differ, so it&apos;s a hint, not proof.</p>
        </div>
      )}
    </section>
  );
}

const PhenoLinks = ({ phenos }: { phenos: { id: string; name: string }[] }) => (
  <p className="flex flex-wrap gap-x-4">
    {phenos.map((p) => (
      <Link key={p.id} href={`/phenos/${p.id}`} className={tapLinkClass}>
        {p.name}
      </Link>
    ))}
  </p>
);
