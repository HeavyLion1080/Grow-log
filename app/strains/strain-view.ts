import { compareText, MAX_SEARCH, searchable, type Choice } from "../batches/batch-view";

// The Strains page's search, filters and sort (T99), worked out in the browser from the page's
// link, like the Batches page (T90). Plain functions, safe for client components.

/** One strain on the list, with what the filters and sorts need. */
export type StrainRow = {
  id: string;
  name: string;
  breeder: string;
  cross: string | null;
  /** Other names it goes by, e.g. "GG4" (T165). */
  nicknames: string[];
  isAutoflower: boolean;
  hasKeeper: boolean;
  /** Batches growing or drying now, like on Home: current, and not dried (T99). */
  growing: number;
  /** A current batch the grower tagged as a mother, whatever its stage or plants left (T170). */
  hasMother: boolean;
  /** Its latest harvest that counts, in milliseconds, if it was ever harvested (T166). */
  lastHarvest?: { at: number; isEstimated: boolean };
  /** Any batch at all, also archived, split or dried, so the Batches page can filter by it. */
  hasBatches: boolean;
  /** When it was added, in milliseconds. */
  createdAt: number;
};

export const STRAIN_SORTS = {
  name: "Name",
  breeder: "Breeder",
  newest: "Newest added",
  growing: "Most growing",
  lastRun: "Longest since last run",
} as const;
export type StrainSort = keyof typeof STRAIN_SORTS;

export const KIND_FILTERS = { auto: "Autoflowers", photo: "Photoperiod" } as const;
export type KindFilter = keyof typeof KIND_FILTERS;

export const GROWING_FILTERS = { yes: "Growing or drying now", no: "Not growing now" } as const;
export type GrowingFilter = keyof typeof GROWING_FILTERS;

export type StrainView = {
  search?: string;
  /** A breeder as it's matched: no capitals, so "Seedsman" and "seedsman" are one. */
  breeder?: string;
  kind?: KindFilter;
  keepers?: true;
  mothers?: true;
  growing?: GrowingFilter;
  sort: StrainSort;
};

const breederKey = (breeder: string) => breeder.trim().toLowerCase();

/** Reads the view from the page's link. Anything that doesn't exist is left out. */
export function readStrainView(
  params: { get: (name: string) => string | null },
  strains: Pick<StrainRow, "breeder">[],
): StrainView {
  const breeder = breederKey(params.get("breeder") ?? "");
  const kind = params.get("kind") ?? "";
  const growing = params.get("growing") ?? "";
  const sort = params.get("sort") ?? "";
  return {
    search: params.get("search")?.trim().slice(0, MAX_SEARCH) || undefined,
    breeder: breeder && strains.some((s) => breederKey(s.breeder) === breeder) ? breeder : undefined,
    kind: Object.hasOwn(KIND_FILTERS, kind) ? (kind as KindFilter) : undefined,
    keepers: params.get("keepers") === "1" || undefined,
    mothers: params.get("mothers") === "1" || undefined,
    growing: Object.hasOwn(GROWING_FILTERS, growing) ? (growing as GrowingFilter) : undefined,
    sort: Object.hasOwn(STRAIN_SORTS, sort) ? (sort as StrainSort) : "name",
  };
}

/** The view as the page's link has it, e.g. "?breeder=seedsman&growing=yes". Empty for the plain list. */
export function strainViewQuery(view: StrainView): string {
  const params = new URLSearchParams();
  for (const key of ["search", "breeder", "kind", "growing"] as const) {
    const value = view[key];
    if (value) params.set(key, value);
  }
  if (view.keepers) params.set("keepers", "1");
  if (view.mothers) params.set("mothers", "1");
  if (view.sort !== "name") params.set("sort", view.sort);
  return params.size > 0 ? `?${params}` : "";
}

/** True if any strain can be left out by the view. */
export function hasStrainFilter(view: StrainView): boolean {
  return Boolean(view.search || view.breeder || view.kind || view.keepers || view.mothers || view.growing);
}

/**
 * True if every word typed is somewhere in the strain's name, breeder, cross or nicknames, in any
 * order, so a parent's name finds its crosses, and "GG4" finds Gorilla Glue #4 (T165). "#4" isn't "#40": it finds "Gorilla Glue #4" only.
 */
export function matchesStrainSearch(
  s: Pick<StrainRow, "name" | "breeder" | "cross" | "nicknames">,
  search?: string,
) {
  if (!search) return true;
  const text = searchable(`${s.name} ${s.breeder} ${s.cross ?? ""} ${s.nicknames.join(" ")}`);
  return searchable(search)
    .split(/\s+/)
    // A "#" alone is the start of a number that's still being typed.
    .filter((word) => word && word !== "#")
    .every((word) =>
      /^#\d+$/.test(word) ? new RegExp(`${word}(?!\\d)`).test(text) : text.includes(word),
    );
}

/** True if the strain matches the search and every filter picked. */
export function matchesStrain(s: StrainRow, view: StrainView): boolean {
  return (
    matchesStrainSearch(s, view.search) &&
    (!view.breeder || breederKey(s.breeder) === view.breeder) &&
    (!view.kind || s.isAutoflower === (view.kind === "auto")) &&
    (!view.keepers || s.hasKeeper) &&
    (!view.mothers || s.hasMother) &&
    (!view.growing || (s.growing > 0) === (view.growing === "yes"))
  );
}

const byName = (a: StrainRow, b: StrainRow) =>
  compareText(a.name, b.name) || compareText(a.breeder, b.breeder);

const SORTERS: Record<StrainSort, (a: StrainRow, b: StrainRow) => number> = {
  name: byName,
  breeder: (a, b) => compareText(a.breeder, b.breeder) || byName(a, b),
  newest: (a, b) => b.createdAt - a.createdAt || byName(a, b),
  growing: (a, b) => b.growing - a.growing || byName(a, b),
  // What hasn't been run in a while: never harvested first, by name, since those have waited
  // longest (T212), then the oldest harvest.
  lastRun: (a, b) =>
    Number(!b.lastHarvest) - Number(!a.lastHarvest) ||
    (a.lastHarvest?.at ?? 0) - (b.lastHarvest?.at ?? 0) ||
    byName(a, b),
};

/** Every strain in the view's order, matching or not, since cards are hidden, not removed. */
export function sortStrains<T extends StrainRow>(strains: T[], sort: StrainSort): T[] {
  return strains.toSorted(SORTERS[sort]);
}

/** One choice per breeder, ignoring capitals, spelled as the first strain in A to Z order has it. */
export function breederChoices(strains: Pick<StrainRow, "breeder">[]): Choice[] {
  const choices = new Map<string, string>();
  for (const { breeder } of strains.toSorted((a, b) => compareText(a.breeder, b.breeder))) {
    const key = breederKey(breeder);
    if (key && !choices.has(key)) choices.set(key, breeder.trim());
  }
  return [...choices].map(([value, label]) => ({ value, label }));
}
