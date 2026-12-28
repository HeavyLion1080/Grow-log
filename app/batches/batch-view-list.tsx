"use client";

import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useReloaded } from "../list-reload";
import type { RoomOption } from "./batch-form";
import type { Stage } from "./batch-status";
import {
  ageText,
  arrange,
  changeView,
  filterChoices,
  filterNames,
  GROUPS,
  hasFilter,
  keptShown,
  leavesOutOthers,
  KEEPER_FILTERS,
  SEX_FILTERS,
  MOTHER_FILTERS,
  type KeeperFilter,
  type SexFilter,
  type MotherFilter,
  matchesPheno,
  nicknameNote,
  readView,
  SORTS,
  viewQuery,
  withoutFilters,
  type BatchView,
  type GroupBy,
  type PhenoRef,
  type Shown,
  type SortBy,
  type ViewBatch,
} from "./batch-view";
import { EstimatedTag } from "./estimated-tag";
import { cardId } from "./list-link";
import { Pick, SearchBox } from "./list-controls";
import { SearchPick } from "./search-pick";
import { deviceTimeZone, useToday } from "./use-today";

/** What a batch shows, made on the server. */
type WithCard = { id: string; card: ReactNode };
type ListedBatch = ViewBatch &
  WithCard & {
    /** The card already shows its total age, so sorting by age doesn't add it again. */
    showsAge: boolean;
  };
type OtherBatch = PhenoRef & WithCard;

type Props = {
  /** The batches still growing, drying or dried, newest first. */
  batches: ListedBatch[];
  split: OtherBatch[];
  archived: OtherBatch[];
  rooms: RoomOption[];
};

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const cardClass = "rounded-lg border border-zinc-200 p-3 dark:border-zinc-800";
const summaryClass = "cursor-pointer text-sm text-zinc-600 dark:text-zinc-400";

/**
 * The batches, filtered, grouped and sorted the way the grower picks (T90). The view is only in the
 * page's link, so a reload keeps it. The list is one flat list, and cards that don't match are
 * hidden, not removed, so a half-filled form in one survives a change of the view.
 */
export function BatchViewList({ batches, split, archived, rooms }: Props) {
  const params = useSearchParams();
  // Empty on the server, like in StageDay.
  const today = useToday();
  const clock = today ? { today, timeZone: deviceTimeZone() } : undefined;
  const [isDriedOpen, setIsDriedOpen] = useState(false);

  const others = [...split, ...archived];
  const view = readView(params, [...batches, ...others], rooms);
  const query = viewQuery(view);

  // What has matched since the view was picked, so a batch that stops matching after a save stays.
  // Coming back to the page starts it over with what matches now (T167).
  const [seen, setSeen] = useState<{ query: string; shown: Shown }>({ query, shown: new Map() });
  const { isReloaded, done } = useReloaded(batches);
  const shown = keptShown(seen, query, isReloaded);
  const list = arrange(batches, view, rooms, shown, clock);
  const matching = [...list.groups.flatMap((g) => g.batches), ...list.dried].filter(
    (b) => !list.stale.has(b.id),
  );
  if (isReloaded) done();
  if (isReloaded || seen.query !== query || matching.some((b) => shown.get(b.id) !== b)) {
    setSeen({ query, shown: new Map([...shown, ...matching.map((b) => [b.id, b] as const)]) });
  }

  const choices = filterChoices(batches, others, view, rooms);
  const names = filterNames(view, choices);

  function show(next: BatchView) {
    // Not a navigation: the batches are all here already.
    window.history.replaceState(null, "", window.location.pathname + viewQuery(next));
  }
  // From the link as it is now, since a search typed just before may not be in `view` yet.
  const latestView = () =>
    readView(new URLSearchParams(window.location.search), [...batches, ...others], rooms);
  const pick = (change: Partial<BatchView>) => show(changeView(latestView(), change));

  const card = (b: ListedBatch, isHidden = false, isDried = false) => (
    <li
      key={b.id}
      id={cardId(b.id)}
      hidden={isHidden}
      data-folded={isDried && isHidden ? "dried" : undefined}
      className={cardClass}
    >
      {list.stale.has(b.id) && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {list.stale.get(b.id) === "dried"
            ? "Dried, so it moves to Dried batches when you change the view or come back to the page."
            : "No longer matches the filter. It leaves this list when you change the view or come back to the page."}
        </p>
      )}
      {b.card}
      {view.sort === "breeder" && (
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Breeder: {b.breeder}</p>
      )}
      <NicknameNote batch={b} search={view.search} />
      {view.sort === "age" && clock && b.age && !b.showsAge && !isFirstStage(b.stage) && (
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {ageText(b.age, clock)}
          {b.age.startedAt && b.age.isEstimated && <EstimatedTag />}
        </p>
      )}
    </li>
  );

  // One array, also for the dried and hidden ones: React only keeps a card, and what's typed in its
  // forms, while it moves within the same array.
  const items = [
    ...list.groups.flatMap((g) => [
      view.group && (
        <li key={`group-${g.key}`} className="mt-3 flex flex-wrap items-baseline gap-x-2">
          <h2 className="text-lg font-medium">{g.name}</h2>
          <span className="text-sm text-zinc-500">
            {count(g.matchCount, "batch", "batches")} · {count(g.plantCount, "plant", "plants")}
          </span>
        </li>
      ),
      ...g.batches.map((b) => card(b)),
    ]),
    list.dried.length > 0 && (
      <li key="dried" className="mt-3">
        <button
          type="button"
          aria-expanded={isDriedOpen}
          data-unfold="dried"
          onClick={() => setIsDriedOpen(!isDriedOpen)}
          className={`${summaryClass} min-h-11`}
        >
          <span aria-hidden>{isDriedOpen ? "▾" : "▸"}</span> {list.dried.some((b) => b.stage === "Frozen") ? "Dried and frozen" : "Dried"} batches ({list.driedCount})
        </button>
      </li>
    ),
    ...list.dried.map((b) => card(b, !isDriedOpen, true)),
    ...list.hidden.map((b) => card(b, true)),
  ];

  return (
    <>
      <SearchBox value={view.search ?? ""} onSearch={(search) => pick({ search })} />
      <details>
        <summary className="cursor-pointer font-medium">Filter, group and sort</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <SearchPick
            label="Strain"
            all="All strains"
            value={view.strain}
            choices={choices.strains}
            onPick={(strain) => pick({ strain })}
          />
          {view.strain ? (
            <Pick
              label="Pheno"
              all="All phenos"
              value={view.pheno}
              choices={choices.phenos}
              onPick={(pheno) => pick({ pheno })}
            />
          ) : (
            <span />
          )}
          <Pick
            label="Stage"
            all="All stages"
            value={view.stage}
            choices={choices.stages}
            onPick={(stage) => pick({ stage: stage as Stage | undefined })}
          />
          <Pick
            label="Room"
            all="All rooms"
            value={view.room}
            choices={choices.rooms}
            onPick={(room) => pick({ room })}
          />
          {view.room && (
            <Pick
              label="Table"
              all="All tables"
              value={view.table}
              choices={choices.tables}
              onPick={(table) => pick({ table })}
            />
          )}
          {view.table && (
            <Pick
              label="Zone"
              all="All zones"
              value={view.zone}
              choices={choices.zones}
              onPick={(zone) => pick({ zone })}
            />
          )}
          <Pick
            label="Mothers"
            all="With mothers"
            value={view.mothers}
            choices={Object.entries(MOTHER_FILTERS).map(([value, label]) => ({ value, label }))}
            onPick={(mothers) => pick({ mothers: mothers as MotherFilter | undefined })}
          />
          <Pick
            label="Keepers"
            all="All phenos"
            value={view.keepers}
            choices={Object.entries(KEEPER_FILTERS).map(([value, label]) => ({ value, label }))}
            onPick={(keepers) => pick({ keepers: keepers as KeeperFilter | undefined })}
          />
          <Pick
            label="Sex"
            all="Any sex"
            value={view.sex}
            choices={Object.entries(SEX_FILTERS).map(([value, label]) => ({ value, label }))}
            onPick={(sex) => pick({ sex: sex as SexFilter | undefined })}
          />
          {choices.runs.length > 0 && (
            <Pick label="Run" all="Any run" value={view.run} choices={choices.runs} onPick={(run) => pick({ run })} />
          )}
          <Pick
            label="Group by"
            all="No groups"
            value={view.group}
            choices={Object.entries(GROUPS).map(([value, label]) => ({ value, label }))}
            onPick={(group) => pick({ group: group as GroupBy | undefined })}
          />
          <Pick
            label="Sort by"
            value={view.sort}
            choices={Object.entries(SORTS).map(([value, label]) => ({ value, label }))}
            onPick={(sort) => pick({ sort: sort as SortBy })}
          />
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-x-3 text-sm">
        <p role="status" className="min-w-0 wrap-anywhere">
          {hasFilter(view)
            ? `Showing ${list.matchCount} of ${count(list.totalCount, "batch", "batches")}`
            : count(list.matchCount, "batch", "batches")}
          , {count(list.plantCount, "plant", "plants")}
          {names.map((name) => ` · ${name}`)}
        </p>
        {hasFilter(view) && (
          <button
            type="button"
            onClick={() => {
              // Not every phone leaves the search box on a tap, and it would search again later.
              if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
              show(withoutFilters(latestView()));
            }}
            className="min-h-11 underline"
          >
            Show all
          </button>
        )}
      </div>

      {list.matchCount === 0 && (
        <p className="text-zinc-500">
          {!hasFilter(view)
            ? "Nothing growing or drying right now."
            : view.stage
              ? "No batches match."
              : "No growing or drying batches match."}
        </p>
      )}

      <ul className="flex flex-col gap-3">{items}</ul>

      {/* They have no stage or place any more, so they're left out while one is picked. */}
      <OtherBatches title="Split batches" batches={split} view={view} />
      <OtherBatches title="Archived batches" batches={archived} view={view} />
    </>
  );
}

/** Says which strain it is when only its nickname was typed (T165). */
function NicknameNote({ batch, search }: { batch: PhenoRef; search?: string }) {
  const note = nicknameNote(batch, search);
  return note && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{note}</p>;
}

/** Seedlings and clones are in their first stage, so their day count is already their age. */
function isFirstStage(stage?: Stage): boolean {
  return stage === "Seedling" || stage === "Clone";
}

/** Split or archived batches, folded. Hidden, not removed, like the cards above. */
function OtherBatches({
  title,
  batches,
  view,
}: {
  title: string;
  batches: OtherBatch[];
  view: BatchView;
}) {
  const matching = new Set(
    leavesOutOthers(view) ? [] : batches.filter((b) => matchesPheno(b, view)).map((b) => b.id),
  );
  if (batches.length === 0) return null;
  return (
    <details hidden={matching.size === 0}>
      <summary className={summaryClass}>
        {title} ({matching.size})
      </summary>
      <ul className="mt-3 flex flex-col gap-3">
        {batches.map((b) => (
          <li key={b.id} id={cardId(b.id)} hidden={!matching.has(b.id)} className={cardClass}>
            {b.card}
            <NicknameNote batch={b} search={view.search} />
          </li>
        ))}
      </ul>
    </details>
  );
}
