"use client";

import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useReloaded } from "../list-reload";
import { Pick, SearchBox } from "../batches/list-controls";
import {
  breederChoices,
  GROWING_FILTERS,
  hasStrainFilter,
  KIND_FILTERS,
  matchesStrain,
  readStrainView,
  sortStrains,
  STRAIN_SORTS,
  strainViewQuery,
  type GrowingFilter,
  type KindFilter,
  type StrainRow,
  type StrainSort,
  type StrainView,
} from "./strain-view";

type ListedStrain = StrainRow & { card: ReactNode };

const cardClass = "rounded-lg border border-zinc-200 p-3 dark:border-zinc-800";

const choicesOf = (names: Record<string, string>) =>
  Object.entries(names).map(([value, label]) => ({ value, label }));

/**
 * The strains, searched, filtered and sorted in the browser (T99). What's picked is only in the
 * page's link, like on the Batches page. Cards that don't match are hidden, not removed, so a
 * half-filled form in one survives a change of the view, and a strain that stops matching after a
 * save stays in its place, marked, until the view changes or the grower comes back to the page
 * (T201), so what the save said can still be read.
 */
export function StrainViewList({ strains }: { strains: ListedStrain[] }) {
  const params = useSearchParams();
  const view = readStrainView(params, strains);
  const query = strainViewQuery(view);

  // What has matched since the view was picked, like the Batches page's list.
  const [seen, setSeen] = useState<{ query: string; ids: Set<string> }>({
    query,
    ids: new Set(),
  });
  // Coming back to the page starts it over with what matches now (T201).
  const { isReloaded, done } = useReloaded(strains);
  const shownBefore = seen.query === query && !isReloaded ? seen.ids : new Set<string>();
  const matching = strains.filter((s) => matchesStrain(s, view));
  if (isReloaded) done();
  if (isReloaded || seen.query !== query || matching.some((s) => !shownBefore.has(s.id))) {
    setSeen({ query, ids: new Set([...shownBefore, ...matching.map((s) => s.id)]) });
  }
  const matchingIds = new Set(matching.map((s) => s.id));

  function show(next: StrainView) {
    // Not a navigation: the strains are all here already.
    window.history.replaceState(null, "", window.location.pathname + strainViewQuery(next));
  }
  // From the link as it is now, since a search typed just before may not be in `view` yet.
  const pick = (change: Partial<StrainView>) =>
    show({ ...readStrainView(new URLSearchParams(window.location.search), strains), ...change });

  return (
    <div className="flex flex-col gap-4">
      <SearchBox
        label="Search strains"
        placeholder="Strain, nickname, breeder or cross"
        value={view.search ?? ""}
        onSearch={(search) => pick({ search: search || undefined })}
      />
      <details>
        <summary className="cursor-pointer font-medium">Filter and sort</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Pick
            label="Breeder"
            all="All breeders"
            value={view.breeder}
            choices={breederChoices(strains)}
            onPick={(breeder) => pick({ breeder })}
          />
          <Pick
            label="Autoflower"
            all="Both"
            value={view.kind}
            choices={choicesOf(KIND_FILTERS)}
            onPick={(kind) => pick({ kind: kind as KindFilter | undefined })}
          />
          <Pick
            label="Keepers"
            all="All strains"
            value={view.keepers ? "1" : undefined}
            choices={[{ value: "1", label: "Has a keeper" }]}
            onPick={(keepers) => pick({ keepers: keepers ? true : undefined })}
          />
          <Pick
            label="Mothers"
            all="All strains"
            value={view.mothers ? "1" : undefined}
            choices={[{ value: "1", label: "Has a mother" }]}
            onPick={(mothers) => pick({ mothers: mothers ? true : undefined })}
          />
          <Pick
            label="Growing"
            all="Growing or not"
            value={view.growing}
            choices={choicesOf(GROWING_FILTERS)}
            onPick={(growing) => pick({ growing: growing as GrowingFilter | undefined })}
          />
          <Pick
            label="Sort by"
            value={view.sort}
            choices={choicesOf(STRAIN_SORTS)}
            onPick={(sort) => pick({ sort: (sort as StrainSort | undefined) ?? "name" })}
          />
        </div>
      </details>

      {hasStrainFilter(view) && (
        <p className="flex flex-wrap gap-x-2 text-sm text-zinc-600 dark:text-zinc-400">
          Showing {matching.length} of {strains.length} strains.
          <button type="button" onClick={() => show({ sort: view.sort })} className="underline">
            Clear filters
          </button>
        </p>
      )}
      {matching.length === 0 && <p className="text-zinc-500">No strains match.</p>}

      <ul className="flex flex-col gap-3">
        {sortStrains(strains, view.sort).map((s) => {
          const isStale = !matchingIds.has(s.id) && shownBefore.has(s.id);
          return (
            <li key={s.id} hidden={!matchingIds.has(s.id) && !isStale} className={cardClass}>
              {isStale && (
                <p className="text-sm text-amber-700 dark:text-amber-500">
                  No longer matches the filter. It leaves this list when you change the view or
                  come back to the page.
                </p>
              )}
              {s.card}
              {/* Why it's on top: these go before the oldest harvest (T212). */}
              {view.sort === "lastRun" && !s.lastHarvest && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Never harvested{s.growing > 0 && ", growing now"}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
