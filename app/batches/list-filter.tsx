"use client";

import { useSearchParams } from "next/navigation";
import type { RoomOption } from "./batch-form";
import {
  filterChoices,
  filterNames,
  hasFilter,
  matchingBatches,
  readView,
  type FilterBatch,
  type PhenoRef,
} from "./batch-view";

/**
 * The batches that match the page's search and filters (T96), for the forms above the list.
 * `others` are the archived and split batches: without them, a strain that only they have would be
 * dropped from the view, and every batch would match.
 */
export function useListFilter<T extends FilterBatch>(
  batches: T[],
  others: PhenoRef[],
  rooms: RoomOption[],
) {
  const view = readView(useSearchParams(), [...batches, ...others], rooms);
  return {
    matching: matchingBatches(batches, view, rooms),
    isFiltered: hasFilter(view),
    /** What's picked, e.g. "Blue Dream · Tent 2". */
    filterName: filterNames(view, filterChoices(batches, others, view, rooms)).join(" · "),
    stage: view.stage,
  };
}

/** Says how many ticked batches the filter hides, so they're left out of the save. */
export function HiddenTicks({
  count,
  verb,
  isSaved = false,
}: {
  count: number;
  /** "noted": Note several (T59). */
  verb: "moved" | "harvested" | "noted" | "watered" | "logged";
  /** After the save, instead of before it. */
  isSaved?: boolean;
}) {
  if (count === 0) return null;
  const isOne = count === 1;
  const done = verb === "noted" ? "given the note" : verb === "logged" ? "included" : verb;
  const be = isSaved ? (isOne ? "was" : "were") : isOne ? "is" : "are";
  return (
    <p className="text-sm text-amber-700 dark:text-amber-500">
      {count} ticked {isOne ? "batch" : "batches"} {be} hidden by the search or filters
      {isSaved
        ? `, so ${isOne ? "it wasn't" : "they weren't"} ${done}.`
        : ` and won't be ${done}.`}
    </p>
  );
}
