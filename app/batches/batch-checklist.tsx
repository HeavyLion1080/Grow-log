"use client";

import { useState, type ReactNode } from "react";
import { tableName, zoneName } from "../rooms/zone-names";
import { batchAndPlantCount, batchCount, plantCountLabel, plantTotal } from "./batch-count";
import type { RoomOption } from "./batch-form";
import type { Stage } from "./batch-status";
import {
  groupItems,
  tableStartsOpen,
  tickState,
  zonesStartOpen,
  type GroupItem,
} from "./checklist-groups";
import { StageDay } from "./stage-day";
import { tagClass } from "./tag-class";

export type ChecklistItem = GroupItem & {
  /** What the row says, e.g. the batch's name and label. */
  content: ReactNode;
};

type Props = {
  items: ChecklistItem[];
  rooms: RoomOption[];
  /** The checkbox's name in the form. */
  name: string;
  ticked: ReadonlySet<string>;
  onTick: (values: string[], isTicked: boolean) => void;
  /** Starts with every table and zone open, for a list that's already ticked. */
  startsOpen?: boolean;
  /** Also a Tick all for each room, e.g. to put a whole flower room in a run (T15). */
  ticksRooms?: boolean;
};

/**
 * Batches to tick, folded by table and by zone inside it (T109), each with Tick all. Used by Move
 * several, Harvest several and a date fix on several batches. Folded rows are only hidden, so
 * their ticks are still sent.
 */
export function BatchChecklist({ items, rooms, name, ticked, onTick, startsOpen = false, ticksRooms }: Props) {
  // Only what was opened or closed by hand, so it stays that way when the filter changes.
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const groups = groupItems(items, rooms);
  const isOneTable = tableStartsOpen(groups);

  const fold = (id: string, isOpenAtFirst: boolean) => {
    const isOpen = toggled.get(id) ?? isOpenAtFirst;
    return { isOpen, onToggle: () => setToggled((prev) => new Map(prev).set(id, !isOpen)) };
  };
  const rows = (inZone: ChecklistItem[]) => (
    <div className="flex flex-col">
      {inZone.map((b) => (
        <label key={b.value} className="flex items-center gap-2 py-1 text-sm">
          <input
            type="checkbox"
            name={name}
            value={b.value}
            checked={ticked.has(b.value)}
            onChange={(e) => onTick([b.value], e.target.checked)}
            // So the bar at the bottom doesn't cover it when tabbing through the list.
            className="scroll-mb-36"
          />
          <span>{b.content}</span>
        </label>
      ))}
    </div>
  );

  return groups.map((room) => (
    <section key={room.id} className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        {room.name && <h3 className="text-sm font-medium">{room.name}</h3>}
        {ticksRooms && room.name && room.tables.length > 1 && (
          <TickRoom name={room.name} items={room.tables.flatMap((t) => t.items)} ticked={ticked} onTick={onTick} />
        )}
      </div>
      {room.tables.map((table) => {
        const [zone, ...otherZones] = table.zones;
        // With batches in only one zone, the table's row names it instead of folding it again.
        const isOneZone = otherZones.length === 0;
        const title = isOneZone && zone.label ? `${table.name} · ${zone.label}` : table.name;
        return (
          <TickFold
            key={table.id}
            title={title}
            fullName={room.name ? tableName(room.name, title) : title}
            items={table.items}
            ticked={ticked}
            onTick={onTick}
            {...fold(table.id, startsOpen || isOneTable)}
          >
            {isOneZone
              ? rows(zone.items)
              : table.zones.map((z) => (
                  <TickFold
                    key={z.id}
                    title={z.label}
                    fullName={zoneName(room.name, table.name, z.label)}
                    items={z.items}
                    ticked={ticked}
                    onTick={onTick}
                    {...fold(z.id, startsOpen || zonesStartOpen(table))}
                  >
                    {rows(z.items)}
                  </TickFold>
                ))}
          </TickFold>
        );
      })}
    </section>
  ));
}

/** A whole room's Tick all. */
function TickRoom({ name, items, ticked, onTick }: { name: string; items: ChecklistItem[] } & Pick<Props, "ticked" | "onTick">) {
  const { isAllTicked, values } = tickState(items, ticked);
  if (values.length === 0) return null;
  return (
    <button
      type="button"
      onClick={() => onTick(values, !isAllTicked)}
      className="min-h-11 shrink-0 text-sm underline"
    >
      {isAllTicked ? "Untick" : "Tick"} all in {name}
    </button>
  );
}

/** A table or zone that folds. Its counts and Tick all also work while it's folded. */
function TickFold({
  title,
  fullName,
  items,
  ticked,
  onTick,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  /** With its room and table, since every table can have an A1. */
  fullName: string;
  items: ChecklistItem[];
  ticked: ReadonlySet<string>;
  onTick: Props["onTick"];
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const { tickedCount, plantCount, motherCount, leftOutCount, isAllTicked, values } = tickState(items, ticked);
  const verb = isAllTicked ? "Untick all" : leftOutCount > 0 ? "Tick all but dried" : "Tick all";
  const details = [
    `${plantCount === undefined ? batchCount(items.length) : batchAndPlantCount(items.length, plantCount)}, ${tickedCount} ticked`,
    motherCount > 0 && `${motherCount} ${motherCount === 1 ? "mother" : "mothers"}`,
    leftOutCount > 0 && `${leftOutCount} dried`,
  ].filter(Boolean);

  return (
    <Fold
      title={title}
      details={details.join(" · ")}
      isOpen={isOpen}
      onToggle={onToggle}
      action={
        values.length > 0 && (
          <button
            type="button"
            aria-label={`${verb} in ${fullName}`}
            onClick={() => onTick(values, !isAllTicked)}
            className="min-h-11 shrink-0 text-sm underline"
          >
            {verb}
          </button>
        )
      }
    >
      {children}
    </Fold>
  );
}

/** A row that opens and closes what's under it, with an optional button next to it. */
export function Fold({
  title,
  details,
  isOpen,
  onToggle,
  action,
  children,
}: {
  title: string;
  details?: string;
  isOpen: boolean;
  onToggle: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={onToggle}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-sm"
        >
          <span aria-hidden className={isOpen ? "rotate-90" : undefined}>
            ▸
          </span>
          <span className="min-w-0 wrap-anywhere">
            {title}
            {details && (
              <span className="block text-zinc-600 dark:text-zinc-400">{details}</span>
            )}
          </span>
        </button>
        {action}
      </div>
      {/* Hidden, not removed, so the ticks in it are still sent. */}
      <div hidden={!isOpen} className="pt-1 pb-3 pl-5">
        {children}
      </div>
    </div>
  );
}

export type RowBatch = {
  label: string;
  strainName: string;
  phenoNumber: number;
  stage?: Stage;
  stageStartedAt?: Date;
  isStageStartEstimated: boolean;
  isMother: boolean;
  /** The plants left now. */
  plantCount: number;
};

/** A row's content: name and label, then stage, day, plants and Mother tag, so a mother isn't ticked unseen. */
export function BatchRow({ batch: b }: { batch: RowBatch }) {
  return (
    <>
      {b.strainName} #{b.phenoNumber} <span className="text-zinc-500">{b.label}</span>{" "}
      <span className="flex flex-wrap items-center gap-x-2 text-zinc-600 dark:text-zinc-400">
        <StageDay
          stage={b.stage}
          startedAt={b.stageStartedAt}
          isEstimated={b.isStageStartEstimated}
        />
        <span>{plantCountLabel(b.plantCount)}</span>
        {b.isMother && <span className={tagClass}>Mother</span>}
      </span>
    </>
  );
}

/** Says how many of the ticked batches are mothers, which usually stay put. */
export function MotherNote({ mothers }: { mothers: { plantCount: number }[] }) {
  const count = mothers.length;
  if (count === 0) return null;
  const plants = plantCountLabel(plantTotal(mothers));
  return (
    <p className="text-sm text-amber-700 dark:text-amber-500">
      {count === 1 ? "1 ticked batch is a mother" : `${count} ticked batches are mothers`} ({plants}).
    </p>
  );
}

/** A set of ticked values, with a function that ticks or unticks several at once. */
export function tickedWith(
  prev: ReadonlySet<string>,
  values: string[],
  isTicked: boolean,
): ReadonlySet<string> {
  const next = new Set(prev);
  for (const value of values) {
    if (isTicked) next.add(value);
    else next.delete(value);
  }
  return next;
}
