"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
  leavesOutOthers,
  MOTHER_FILTERS,
  type MotherFilter,
  matchesPheno,
  MAX_SEARCH,
  readView,
  SORTS,
  viewQuery,
  withoutFilters,
  type BatchView,
  type Choice,
  type GroupBy,
  type PhenoRef,
  type Shown,
  type SortBy,
  type ViewBatch,
} from "./batch-view";
import { EstimatedTag } from "./estimated-tag";
import { cardId } from "./list-link";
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
  const [seen, setSeen] = useState<{ query: string; shown: Shown }>({ query, shown: new Map() });
  const shown: Shown = seen.query === query ? seen.shown : new Map();
  const list = arrange(batches, view, rooms, shown, clock);
  const matching = [...list.groups.flatMap((g) => g.batches), ...list.dried].filter(
    (b) => !list.stale.has(b.id),
  );
  if (seen.query !== query || matching.some((b) => shown.get(b.id) !== b)) {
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
            ? "Dried, so it moves to Dried batches when you change the view or reload."
            : "No longer matches the filter. It leaves this list when you change the view or reload."}
        </p>
      )}
      {b.card}
      {view.sort === "breeder" && (
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Breeder: {b.breeder}</p>
      )}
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
          <span aria-hidden>{isDriedOpen ? "▾" : "▸"}</span> Dried batches ({list.driedCount})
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
            value={view.keepers ? "only" : undefined}
            choices={[{ value: "only", label: "Only keepers" }]}
            onPick={(keepers) => pick({ keepers: keepers === "only" || undefined })}
          />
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

/** Seedlings and clones are in their first stage, so their day count is already their age. */
function isFirstStage(stage?: Stage): boolean {
  return stage === "Seedling" || stage === "Clone";
}

/**
 * Searches while typing. The text goes into the link once typing stops for a moment, since Safari
 * refuses too many link changes in a row.
 */
function SearchBox({ value, onSearch }: { value: string; onSearch: (text: string) => void }) {
  const id = useId();
  // Only while it's being typed. After that the box shows what's in the link.
  const [draft, setDraft] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function type(text: string) {
    setDraft(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSearch(text.trim()), 250);
  }
  // Leaving the box, e.g. by tapping a batch or a filter, searches right away.
  function finish() {
    clearTimeout(timer.current);
    if (draft !== undefined && draft.trim() !== value) onSearch(draft.trim());
    setDraft(undefined);
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        Search batches
      </label>
      <input
        id={id}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        maxLength={MAX_SEARCH}
        placeholder="Strain, breeder, label or #3"
        value={draft ?? value}
        onChange={(e) => type(e.target.value)}
        // Enter also closes the phone's keyboard, so the list is in view.
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        onBlur={finish}
        className="w-full rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
      />
    </div>
  );
}

type PickProps = {
  label: string;
  all?: string;
  value?: string;
  choices: Choice[];
  onPick: (value: string | undefined) => void;
};

/** A longer list than this can be searched. */
const MAX_PLAIN_CHOICES = 8;

/** One dropdown. `all` is the choice for nothing picked. A long one can be typed in, like Strain. */
function Pick(props: PickProps) {
  const { all, choices } = props;
  if (all && choices.length > MAX_PLAIN_CHOICES) return <SearchPick {...props} all={all} />;
  return <PlainPick {...props} />;
}

function PlainPick({
  label,
  all,
  value,
  choices,
  onPick,
}: PickProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) => onPick(e.target.value || undefined)}
        className="w-full rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
      >
        {all && <option value="">{all}</option>}
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </div>
  );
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
          </li>
        ))}
      </ul>
    </details>
  );
}
