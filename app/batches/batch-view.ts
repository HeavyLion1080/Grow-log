// How the Batches page is filtered, grouped and sorted (T90). Used in the browser and on the
// server. No server-only imports.
import { isPutAway } from "./batch-status";
import type { Decision } from "@/db/pheno-decisions";
import type { EventType } from "@/db/event-types";
import { SEX_NAMES, type PhenoSex } from "../../db/pheno-sex";
import { tableName, zoneName } from "../rooms/zone-names";
import type { RoomOption } from "./batch-form";
import type { Stage } from "./batch-status";
import { dayNumber, daysBetween, weekNumber, type Clock } from "./day-counter";
import { dayIn } from "./event-time";
import { expectedHarvest, type HarvestBatch } from "./harvest-time";
import type { Herm } from "./sex-tags";
import { byDaysInStage } from "./stage-groups";

/** The stages a batch on the list can be in, in grow order. */
export const LISTED_STAGES = [
  "Seedling",
  "Clone",
  "Veg",
  "Flower",
  "Drying",
  "Dried",
  "Frozen",
] as const satisfies Stage[];

export const GROUPS = {
  stage: "Stage",
  strain: "Strain",
  pheno: "Pheno",
  room: "Room",
  table: "Table",
  zone: "Zone",
} as const;
export type GroupBy = keyof typeof GROUPS;

export const SORTS = {
  newest: "Newest added",
  days: "Most days in stage",
  harvest: "Next to harvest",
  age: "Oldest first",
  rooted: "Rooted longest ago",
  label: "Label",
  strain: "Strain",
  breeder: "Breeder",
} as const;
export type SortBy = keyof typeof SORTS;

/** The longest search that is kept. */
export const MAX_SEARCH = 100;

/** What the grower picked. The IDs, not the names, so a link still works after a rename. */
export type BatchView = {
  /** What was typed in the search box. */
  search?: string;
  strain?: string;
  /** Only with its strain. */
  pheno?: string;
  stage?: Stage;
  room?: string;
  /** Only with its room. */
  table?: string;
  /** Only with its table. */
  zone?: string;
  /** Mothers only, or every batch but mothers (T98). Current batches only. */
  mothers?: MotherFilter;
  /** Only the batches of phenos marked as keepers (T98), or by what was decided on them (T72, T73). */
  keepers?: KeeperFilter;
  /** Only the batches of male or female phenos, of ones not sexed yet, or that hermed (T228). */
  sex?: SexFilter;
  /** Only the batches of one run (T237). */
  run?: string;
  group?: GroupBy;
  sort: SortBy;
};

export const MOTHER_FILTERS = { only: "Only mothers", none: "No mothers" } as const;
export type MotherFilter = keyof typeof MOTHER_FILTERS;

// The keys are in saved links, so they stay.
export const KEEPER_FILTERS = {
  "1": "Only keepers",
  candidates: "Keepers and candidates",
  dropped: "No longer kept",
} as const;
export type KeeperFilter = keyof typeof KEEPER_FILTERS;

export const SEX_FILTERS = { ...SEX_NAMES, unknown: "Not known", herm: "Herm" } as const;
export type SexFilter = keyof typeof SEX_FILTERS;

/** What the archived and split lists are searched and filtered by too. */
export type PhenoRef = {
  label: string;
  strainId: string;
  strainName: string;
  breeder: string;
  /** Other names the strain goes by, e.g. "GG4" (T165). */
  nicknames: string[];
  phenoId: string;
  phenoNumber: number;
  /** The pheno is marked as a keeper. */
  isKeeper?: boolean;
  phenoStatus?: Decision;
  /** Dropped, or kept once and undecided now (T73). */
  isLetGo?: boolean;
  sex?: PhenoSex | null;
  /** The batch hermed, or the one it was split from did. */
  herm?: Herm;
  runId?: string | null;
  runName?: string | null;
};

/** When a batch was sown or cloned, and what its days count up to. */
export type BatchAge = {
  type: EventType;
  /** Undefined if the date is unknown. */
  startedAt?: Date;
  /** Its harvest, or whatever ended its growing. Undefined while it grows. */
  endedAt?: Date;
  endType?: EventType;
  isEstimated: boolean;
};

/** What a current batch is searched and filtered by. */
export type FilterBatch = PhenoRef & { id: string; stage?: Stage; zoneId?: string; isMother: boolean };

export type ViewBatch = FilterBatch & {
  stageStartedAt?: Date;
  isMother: boolean;
  plantCount: number;
  age?: BatchAge;
  /** When it rooted, only while it's still a clone (T55). */
  rootedAt?: Date;
  /** For its expected harvest (T276), only if its flowering time is known. */
  harvest?: HarvestBatch;
};

type Named = { id: string; name: string };
type PlaceLevel = "room" | "table" | "zone";
type Place = Record<PlaceLevel, Named> & { order: Record<PlaceLevel, number> };

/** Each zone's room and table, and its place in the order of the Rooms page. */
export function placesOf(rooms: RoomOption[]): Map<string, Place> {
  const places = new Map<string, Place>();
  let tableCount = 0;
  for (const [roomIndex, room] of rooms.entries()) {
    for (const table of room.tables) {
      for (const { id, label } of table.zones) {
        const order = { room: roomIndex, table: tableCount, zone: places.size };
        places.set(id, { room, table, zone: { id, name: label }, order });
      }
      tableCount += 1;
    }
  }
  return places;
}

/**
 * Reads the view from the page's link. Anything that doesn't exist is left out, and so is a pheno
 * of another strain, or a table or zone that isn't in the room or table picked.
 */
export function readView(
  params: { get: (name: string) => string | null },
  batches: PhenoRef[],
  rooms: RoomOption[],
): BatchView {
  const strain = batches.find((b) => b.strainId === params.get("strain"))?.strainId;
  const pheno = batches.find((b) => b.strainId === strain && b.phenoId === params.get("pheno"));
  const room = rooms.find((r) => r.id === params.get("room"));
  const table = room?.tables.find((t) => t.id === params.get("table"));
  const zone = table?.zones.find((z) => z.id === params.get("zone"));
  const group = params.get("group") ?? "";
  const sort = params.get("sort") ?? "";
  const mothers = params.get("mothers") ?? "";
  const keepers = params.get("keepers") ?? "";
  const sex = params.get("sex") ?? "";
  return {
    search: params.get("search")?.trim().slice(0, MAX_SEARCH) || undefined,
    strain,
    pheno: pheno?.phenoId,
    stage: LISTED_STAGES.find((s) => s === params.get("stage")),
    room: room?.id,
    table: table?.id,
    zone: zone?.id,
    mothers: Object.hasOwn(MOTHER_FILTERS, mothers) ? (mothers as MotherFilter) : undefined,
    keepers: Object.hasOwn(KEEPER_FILTERS, keepers) ? (keepers as KeeperFilter) : undefined,
    sex: Object.hasOwn(SEX_FILTERS, sex) ? (sex as SexFilter) : undefined,
    run: batches.find((b) => b.runId && b.runId === params.get("run"))?.runId ?? undefined,
    group: Object.hasOwn(GROUPS, group) ? (group as GroupBy) : undefined,
    sort: Object.hasOwn(SORTS, sort) ? (sort as SortBy) : "newest",
  };
}

/** The view as the page's link has it, e.g. "?stage=Flower&sort=days". Empty for the plain list. */
export function viewQuery(view: BatchView): string {
  const params = new URLSearchParams();
  for (const key of ["search", "strain", "pheno", "stage", "room", "table", "zone", "mothers", "keepers", "sex", "run", "group"] as const) {
    const value = view[key];
    if (value) params.set(key, value);
  }
  if (view.sort !== "newest") params.set("sort", view.sort);
  return params.size > 0 ? `?${params}` : "";
}

/** The view with one choice changed. A new strain, room or table clears what was picked inside it. */
export function changeView(view: BatchView, change: Partial<BatchView>): BatchView {
  const next = { ...view, ...change };
  if ("strain" in change) next.pheno = undefined;
  if ("room" in change) next.table = undefined;
  if ("room" in change || "table" in change) next.zone = undefined;
  return next;
}

/** The same grouping and sorting, with every batch. */
export function withoutFilters({ group, sort }: BatchView): BatchView {
  return { group, sort };
}

/** True if any batch can be left out by the view. */
export function hasFilter(view: BatchView): boolean {
  return Boolean(
    view.search || view.strain || view.stage || view.room || view.mothers || view.keepers || view.sex || view.run,
  );
}

/**
 * True if the archived and split batches are left out: a stage, room or mother filter is about
 * what's growing now.
 */
export function leavesOutOthers(view: BatchView): boolean {
  return Boolean(view.stage || view.room || view.mothers);
}

/** Text as it's searched: no capitals, accents or apostrophes, since a phone types a curly one. */
export function searchable(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f'\u2018\u2019`]/g, "")
    .toLowerCase();
}

/**
 * True if every word typed is somewhere in the batch's strain, its nicknames, breeder or label, in
 * any order, or is its pheno number. "#1" isn't 10, but does find a strain or label with "#1" in it, like
 * "Gorilla Glue #4" for "#4".
 */
export function matchesSearch(b: PhenoRef, search: string | undefined): boolean {
  if (!search) return true;
  const text = searchable(`${b.strainName} ${b.nicknames.join(" ")} ${b.breeder} ${b.label}`);
  return searchable(search)
    .split(/\s+/)
    // A "#" alone is the start of a number that's still being typed.
    .filter((word) => word && word !== "#")
    .every((word) => {
      const number = /^#?(\d+)$/.exec(word)?.[1];
      if (number && Number(number) === b.phenoNumber) return true;
      return word.startsWith("#") && number
        ? new RegExp(`${word}(?!\\d)`).test(text)
        : text.includes(word);
    });
}

/**
 * What the card says if only a nickname made the batch match (T165), or undefined. With the breeder,
 * since two strains can share a nickname.
 */
export function nicknameNote(b: PhenoRef, search: string | undefined): string | undefined {
  if (matchesSearch({ ...b, nicknames: [] }, search) || !matchesSearch(b, search)) return undefined;
  return `Also called ${b.nicknames.join(", ")} · Breeder: ${b.breeder}`;
}

/** Why a choice was found, if what was typed isn't all in its label: its breeder and nicknames. */
export function foundBy(choice: Choice, typed: string): string | undefined {
  const isInLabel = findChoices([{ value: choice.value, label: choice.label }], typed).length > 0;
  return isInLabel ? undefined : choice.keywords;
}

/** The choices that have every word typed, for a dropdown that can be searched. */
export function findChoices(choices: Choice[], typed: string): Choice[] {
  const words = searchable(typed).split(/\s+/).filter(Boolean);
  return choices.filter(({ label, keywords = "" }) => {
    const text = searchable(`${label} ${keywords}`);
    return words.every((word) => text.includes(word));
  });
}

/** True if the batch matches the search, and is the picked strain and pheno. */
export function matchesPheno(b: PhenoRef, { search, strain, pheno, keepers, sex, run }: BatchView): boolean {
  return (
    matchesSearch(b, search) &&
    (!strain || b.strainId === strain) &&
    (!pheno || b.phenoId === pheno) &&
    (!run || b.runId === run) &&
    (!keepers ||
      (keepers === "dropped" ? b.isLetGo : b.isKeeper || (keepers === "candidates" && b.phenoStatus === "candidate")) === true) &&
    (!sex || (sex === "herm" ? Boolean(b.herm) : sex === "unknown" ? !b.sex : b.sex === sex))
  );
}

function matchesPlace(b: FilterBatch, { room, table, zone }: BatchView, places: Map<string, Place>) {
  if (!room) return true;
  const place = places.get(b.zoneId ?? "");
  return (
    place?.room.id === room &&
    (!table || place.table.id === table) &&
    (!zone || place.zone.id === zone)
  );
}

/** True if the batch matches the search and every filter. */
function matchesView(b: FilterBatch, view: BatchView, places: Map<string, Place>): boolean {
  return (
    matchesPheno(b, view) &&
    matchesPlace(b, view, places) &&
    (!view.stage || b.stage === view.stage) &&
    (!view.mothers || b.isMother === (view.mothers === "only"))
  );
}

/**
 * The batches that match the search and filters, for Move several and Harvest several (T96): those
 * the list counts, and the dried ones it has folded. One that only stays on the list after a save
 * isn't among them.
 */
export function matchingBatches<T extends FilterBatch>(
  batches: T[],
  view: BatchView,
  rooms: RoomOption[],
): T[] {
  const places = placesOf(rooms);
  return batches.filter((b) => matchesView(b, view, places));
}

/** `keywords` can be typed to find it too: a strain's breeder and nicknames. */
export type Choice = { value: string; label: string; keywords?: string };
export type FilterChoices = Record<"strains" | "phenos" | "stages" | "rooms" | "tables" | "zones" | "runs", Choice[]>;

/**
 * What each filter offers: only what some batch has, plus what's picked. `others` are the archived
 * and split batches, whose strains can be picked too. Two strains with one name show their breeder.
 */
export function filterChoices(
  batches: FilterBatch[],
  others: PhenoRef[],
  view: BatchView,
  rooms: RoomOption[],
): FilterChoices {
  const all: PhenoRef[] = [...batches, ...others];
  const strains = [...new Map(all.map((b) => [b.strainId, b])).values()].sort(byStrain);
  const phenos = [
    ...new Map(all.filter((b) => b.strainId === view.strain).map((b) => [b.phenoId, b])).values(),
  ].sort((a, b) => a.phenoNumber - b.phenoNumber);
  const usedZones = new Set(batches.map((b) => b.zoneId));
  const isUsed = (t: RoomOption["tables"][number]) => t.zones.some((z) => usedZones.has(z.id));
  const room = rooms.find((r) => r.id === view.room);
  const table = room?.tables.find((t) => t.id === view.table);
  const choice = ({ id, name }: Named): Choice => ({ value: id, label: name });
  return {
    strains: strains.map((s) => ({
      value: s.strainId,
      label: strainLabel(s, strains),
      keywords: [s.breeder, ...s.nicknames].join(", "),
    })),
    phenos: phenos.map((p) => ({ value: p.phenoId, label: `#${p.phenoNumber}` })),
    stages: LISTED_STAGES.filter(
      (s) => s === view.stage || batches.some((b) => b.stage === s),
    ).map((s) => ({ value: s, label: s })),
    rooms: rooms.filter((r) => r.id === view.room || r.tables.some(isUsed)).map(choice),
    tables: (room?.tables ?? []).filter((t) => t.id === view.table || isUsed(t)).map(choice),
    zones: (table?.zones ?? [])
      .filter((z) => z.id === view.zone || usedZones.has(z.id))
      .map((z) => ({ value: z.id, label: z.label })),
    runs: [...new Map(all.flatMap((b) => (b.runId ? [[b.runId, b.runName ?? ""] as const] : [])))]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => compareText(a.label, b.label)),
  };
}

export const compareText = (a: string, b: string) =>
  a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

function byStrain(a: PhenoRef, b: PhenoRef): number {
  return compareText(a.strainName, b.strainName) || compareText(a.breeder, b.breeder);
}

function strainLabel(b: PhenoRef, all: PhenoRef[]): string {
  const isShared = all.some(
    (o) => o.strainId !== b.strainId && compareText(o.strainName, b.strainName) === 0,
  );
  return isShared ? `${b.strainName} (${b.breeder})` : b.strainName;
}

/**
 * Days since the batch was sown or cloned, the same as "Total since" on its page: today's day
 * number, or the days up to its harvest. Undefined if the start is unknown.
 */
export function ageDays(age: BatchAge | undefined, clock: Clock): number | undefined {
  if (!age?.startedAt) return undefined;
  if (!age.endedAt) return dayNumber(age.startedAt, clock);
  return daysBetween(dayIn(clock.timeZone, age.startedAt), dayIn(clock.timeZone, age.endedAt));
}

const END_NAMES: Partial<Record<EventType, string>> = { harvested: "harvest", dry_done: "dry done" };

/** E.g. "Day 72 since cloned (week 11)", or "72 days, cloned to harvest" once it was cut. */
export function ageText(age: BatchAge, clock: Clock): string {
  const days = ageDays(age, clock);
  const start = age.type === "cloned" ? "cloned" : "sown";
  if (days === undefined) return `Unknown when it was ${start}`;
  if (!age.endedAt) return `Day ${days} since ${start} (week ${weekNumber(days)})`;
  const end = (age.endType && END_NAMES[age.endType]) ?? "the end";
  return `${days} ${days === 1 ? "day" : "days"}, ${start} to ${end}`;
}

/**
 * Oldest first, unknown start dates last. Without a clock (on the server, which doesn't know the
 * grower's day) it goes by when each batch started, until the page is on the device.
 */
function byAge(clock: Clock | undefined) {
  return (a: ViewBatch, b: ViewBatch): number => {
    const [aStart, bStart] = [a.age?.startedAt, b.age?.startedAt];
    if (!aStart || !bStart) return Number(!aStart) - Number(!bStart);
    const days = clock ? ageDays(b.age, clock)! - ageDays(a.age, clock)! : 0;
    return days || aStart.getTime() - bStart.getTime();
  };
}

/** Ready first on top (T276), then the ones without a date, by most days in stage. */
function byHarvest(clock: Clock | undefined) {
  const readyOn = (b: ViewBatch) => (clock && b.harvest && expectedHarvest(b.harvest, clock.timeZone)?.from) ?? "9999";
  return (a: ViewBatch, b: ViewBatch): number => compareText(readyOn(a), readyOn(b)) || byDaysInStage(a, b);
}

/**
 * Clones that rooted first on top, to see which are ready to transplant or go to veg (T152). Then
 * clones that haven't rooted yet, longest cut first, then mothers, which stay rooted, and then the
 * rest, by most days in stage.
 */
function byRooted(a: ViewBatch, b: ViewBatch): number {
  const rank = (x: ViewBatch) =>
    x.stage !== "Clone" ? 3 : x.isMother ? 2 : x.rootedAt ? 0 : 1;
  return (
    rank(a) - rank(b) ||
    (a.rootedAt && b.rootedAt ? a.rootedAt.getTime() - b.rootedAt.getTime() : 0) ||
    byDaysInStage(a, b)
  );
}

function sorter(sort: SortBy, clock: Clock | undefined): (a: ViewBatch, b: ViewBatch) => number {
  const byName = (a: ViewBatch, b: ViewBatch) => byStrain(a, b) || a.phenoNumber - b.phenoNumber;
  switch (sort) {
    case "newest":
      return () => 0; // The order they're loaded in.
    case "days":
      return byDaysInStage;
    case "harvest":
      return byHarvest(clock);
    case "age":
      return byAge(clock);
    case "rooted":
      return byRooted;
    case "label":
      return (a, b) => compareText(a.label, b.label) || byName(a, b);
    case "strain":
      return (a, b) => byName(a, b) || compareText(a.label, b.label);
    case "breeder":
      return (a, b) =>
        compareText(a.breeder, b.breeder) || byName(a, b) || compareText(a.label, b.label);
  }
}

/** A heading of the grouped list. Batches with the same key go together. */
export type Group = { key: string; name: string };

/** Finds each batch's group, and puts groups in order: stages as they grow, rooms as on the Rooms page. */
function grouping(group: GroupBy | undefined, batches: ViewBatch[], places: Map<string, Place>) {
  const stageOrder = (b: ViewBatch) => {
    const i = LISTED_STAGES.findIndex((s) => s === b.stage);
    return i === -1 ? LISTED_STAGES.length : i;
  };

  const inPlace = (level: PlaceLevel, nameOf: (p: Place) => string) => {
    const placeOf = (b: ViewBatch) => places.get(b.zoneId ?? "");
    const orderOf = (b: ViewBatch) => placeOf(b)?.order[level] ?? places.size;
    return {
      groupOf: (b: ViewBatch): Group => {
        const place = placeOf(b);
        return place
          ? { key: place[level].id, name: nameOf(place) }
          : { key: "none", name: "No zone yet" };
      },
      compare: (a: ViewBatch, b: ViewBatch) => orderOf(a) - orderOf(b),
    };
  };

  switch (group) {
    case undefined:
      return { groupOf: (): Group => ({ key: "all", name: "" }), compare: () => 0 };
    case "stage":
      return {
        groupOf: (b: ViewBatch): Group => ({
          key: b.stage ?? "none",
          name: b.stage ?? "No stage yet",
        }),
        compare: (a: ViewBatch, b: ViewBatch) => stageOrder(a) - stageOrder(b),
      };
    case "strain":
      return {
        groupOf: (b: ViewBatch): Group => ({ key: b.strainId, name: strainLabel(b, batches) }),
        compare: byStrain,
      };
    case "pheno":
      return {
        groupOf: (b: ViewBatch): Group => ({
          key: b.phenoId,
          name: `${strainLabel(b, batches)} #${b.phenoNumber}`,
        }),
        compare: (a: ViewBatch, b: ViewBatch) => byStrain(a, b) || a.phenoNumber - b.phenoNumber,
      };
    case "room":
      return inPlace("room", (p) => p.room.name);
    case "table":
      return inPlace("table", (p) => tableName(p.room.name, p.table.name));
    case "zone":
      return inPlace("zone", (p) => zoneName(p.room.name, p.table.name, p.zone.name));
  }
}

/** Where a batch was on the list: the one its group's heading was made from. */
export type Shown = ReadonlyMap<string, ViewBatch>;

/**
 * What `arrange` keeps in place after a save: everything that matched since this view was picked.
 * Another view, or coming back to the page (T167), starts it over, so nothing is kept then.
 */
export function keptShown(
  seen: { query: string; shown: Shown },
  query: string,
  isReloaded: boolean,
): Shown {
  return seen.query === query && !isReloaded ? seen.shown : new Map();
}

export type ArrangedGroup<T> = Group & {
  /** The ones that match, then sorted in with them the `stale` ones. */
  batches: T[];
  /** Only of those that match. */
  matchCount: number;
  plantCount: number;
};

export type Arranged<T> = {
  groups: ArrangedGroup<T>[];
  /** Batches that left the list after a save, and why. They stay where they were. */
  stale: Map<string, "dried" | "filter">;
  /** Dried batches, for their own list. Empty if the main list has them. */
  dried: T[];
  /** How many of those match. */
  driedCount: number;
  /** Every other batch. */
  hidden: T[];
  matchCount: number;
  plantCount: number;
  /** How many batches the main list has without filters. */
  totalCount: number;
};

/**
 * Lays out the list. Dried batches have their own list, so the totals match the home page, unless
 * the grower picked that stage. A batch in `shown` that stops matching after a save stays where it
 * was, so what the save said can still be read.
 */
export function arrange<T extends ViewBatch>(
  batches: T[],
  view: BatchView,
  rooms: RoomOption[],
  shown: Shown,
  clock?: Clock,
): Arranged<T> {
  const places = placesOf(rooms);
  const matches = (b: T) => matchesView(b, view, places);
  const isMain = (b: T) => (view.stage ? b.stage === view.stage : !isPutAway(b.stage));

  const main = batches.filter((b) => isMain(b) && matches(b));
  const mainIds = new Set(main.map((b) => b.id));
  const isDriedList = (b?: ViewBatch) => !view.stage && isPutAway(b?.stage);
  const driedMatches = batches.filter((b) => isDriedList(b) && matches(b));
  const driedIds = new Set(
    // One that was only just dried stays in the main list.
    driedMatches.filter((b) => !shown.has(b.id) || isDriedList(shown.get(b.id))).map((b) => b.id),
  );
  const stale: Arranged<T>["stale"] = new Map(
    batches
      .filter((b) => shown.has(b.id) && !mainIds.has(b.id) && !driedIds.has(b.id))
      .map((b) => [b.id, driedMatches.includes(b) ? "dried" : "filter"]),
  );
  // A stale one goes by what it was, so it stays under its old heading and in its old place.
  const asShown = (batch: T) => ({
    batch,
    as: stale.has(batch.id) ? shown.get(batch.id)! : batch,
  });
  const isListed = (b: T) => stale.has(b.id) || mainIds.has(b.id) || driedIds.has(b.id);
  const all = batches.filter(isListed).map(asShown);
  const inDried = ({ batch, as }: (typeof all)[number]) => !mainIds.has(batch.id) && isDriedList(as);

  const { groupOf, compare } = grouping(view.group, batches, places);
  const bySort = sorter(view.sort, clock);
  const listed = all.filter((l) => !inDried(l));
  listed.sort((a, b) => compare(a.as, b.as) || bySort(a.as, b.as));

  const groups = new Map<string, ArrangedGroup<T>>();
  for (const { batch, as } of listed) {
    const { key, name } = groupOf(as);
    const group = groups.get(key) ?? { key, name, batches: [], matchCount: 0, plantCount: 0 };
    groups.set(key, group);
    group.batches.push(batch);
    if (stale.has(batch.id)) continue;
    group.matchCount += 1;
    group.plantCount += batch.plantCount;
  }

  return {
    groups: [...groups.values()],
    stale,
    dried: all
      .filter(inDried)
      .sort((a, b) => bySort(a.as, b.as))
      .map((l) => l.batch),
    driedCount: driedIds.size,
    hidden: batches.filter((b) => !isListed(b)),
    matchCount: main.length,
    plantCount: main.reduce((sum, b) => sum + b.plantCount, 0),
    totalCount: batches.filter((b) => (isPutAway(view.stage) ? b.stage === view.stage : !isPutAway(b.stage))).length,
  };
}

/** What's picked, for the line above the list, e.g. ["Blue Dream", "#3", "Flower", "Tent · A1"]. */
export function filterNames(view: BatchView, choices: FilterChoices): string[] {
  const label = (list: Choice[], value?: string) => list.find((c) => c.value === value)?.label;
  return [
    view.search && `"${view.search}"`,
    label(choices.strains, view.strain),
    label(choices.phenos, view.pheno),
    view.stage,
    label(choices.rooms, view.room),
    label(choices.tables, view.table),
    label(choices.zones, view.zone),
    view.mothers && MOTHER_FILTERS[view.mothers],
    view.keepers && KEEPER_FILTERS[view.keepers],
    view.sex && { ...SEX_FILTERS, unknown: "Sex not known" }[view.sex],
    label(choices.runs, view.run),
  ].filter((name): name is string => Boolean(name));
}
