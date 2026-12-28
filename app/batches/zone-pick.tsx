"use client";

import { useId, useMemo, useRef, useState } from "react";
import { gridOf } from "../rooms/zone-labels";
import { plantCountLabel, plantTotal } from "./batch-count";
import type { RoomOption } from "./batch-form";
import { HiddenSelect, useHiddenSelect } from "./hidden-select";
import { freeText, inZoneText, zoneSpace, type ZoneBatch } from "./zone-use";
import { useZoneUse } from "./zone-use-provider";
import { enterTakes, findPlaces, pickable, zonePlaces, type Found } from "./zone-search";

/** More matches than this aren't listed: typing one more word is quicker than scrolling. */
const MAX_FOUND = 50;

const inputClass =
  "w-full rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const choiceClass =
  "rounded border border-zinc-300 px-3 py-2 text-left wrap-anywhere dark:border-zinc-700";
/** A zone something stands in. Dimmed with a color that still reads well, since it can be picked too. */
const usedClass = "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400";
const pickedClass = "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900";

type Props = {
  label: string;
  /** The field's name in the form. Left out if the form sends its own state. */
  name?: string;
  rooms: RoomOption[];
  /** The picked zone, or "" for none. */
  value: string;
  /** The room it opens in while nothing is picked. */
  startRoomId?: string;
  /** The batch being moved or split: its own zone says "here now". */
  hereBatchId?: string;
  /** What else in the same form goes in a zone, by its ID, e.g. another new batch of a split (T236). */
  alsoPicked?: Record<string, string[]>;
  /** False where what's in a zone now doesn't matter, like when a past move is corrected. */
  showsUse?: boolean;
  /** Gets the zone's ID, or "" if looking for another one cleared it. */
  onPick: (zoneId: string) => void;
};

/**
 * Picks a zone room by room (T205): tap a room, then a table, then a zone, or type to narrow down
 * what's listed at each step (T100). It's open while nothing is picked, and folds to the zone's full
 * name once one is. Opening another room or table, or typing, clears the pick, so Save can't use the
 * old zone by mistake, and "Keep" brings it back. It shows what's in each zone now and how many are
 * free (T217), never blocking one, since zones can be shared.
 */
export function ZonePick({
  label,
  name,
  rooms: allRooms,
  value,
  startRoomId,
  hereBatchId,
  alsoPicked,
  showsUse = true,
  onPick,
}: Props) {
  // Here, so no form can offer a hidden zone (T65, T68).
  const rooms = useMemo(() => pickable(allRooms), [allRooms]);
  const allUse = useZoneUse();
  const use = showsUse ? allUse : undefined;
  /** Under a room or table: how many of its zones are free. */
  const space = (zones: { id: string }[]) =>
    use && <span className="block text-xs opacity-75">{freeText(zoneSpace(zones, use))}</span>;
  /**
   * Under something found by typing. Not in its name: Enter and the search go by that, so "a1"
   * would stop finding A1.
   */
  const foundNote = (f: Found) => {
    if (!use) return undefined;
    if (f.zoneId) {
      const batches = use[f.zoneId];
      const isHere = batches?.some((b) => b.id === hereBatchId);
      return (
        <span className="block text-xs opacity-75">
          {inZoneText(batches)}
          {isHere && " (here now)"}
          {alsoText(alsoPicked?.[f.zoneId])}
        </span>
      );
    }
    const found = rooms.find((r) => r.id === f.roomId)?.tables ?? [];
    return space(found.filter((t) => !f.tableId || t.id === f.tableId).flatMap((t) => t.zones));
  };
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const { selectRef, isMissing, pick, onInvalid } = useHiddenSelect(boxRef);
  const places = useMemo(() => zonePlaces(rooms), [rooms]);
  const choices = useMemo(() => places.map((z) => ({ value: z.id })), [places]);
  const picked = places.find((z) => z.id === value);

  const [isOpen, setIsOpen] = useState(false);
  const [typed, setTyped] = useState("");
  // Where the picker is now. With one room there's nothing to pick first.
  const [roomId, setRoomId] = useState(
    picked?.roomId ?? startRoomId ?? (rooms.length === 1 ? rooms[0].id : undefined),
  );
  const [tableId, setTableId] = useState(picked?.tableId);
  /** The zone that looking for another one cleared, to go back to. */
  const [clearedId, setClearedId] = useState<string>();
  const cleared = places.find((z) => z.id === clearedId);

  const room = rooms.find((r) => r.id === roomId);
  // A room with one table opens straight on its zones.
  const table =
    room?.tables.length === 1 ? room.tables[0] : room?.tables.find((t) => t.id === tableId);

  function choose(zoneId: string) {
    const place = places.find((z) => z.id === zoneId);
    pick(zoneId);
    setRoomId(place?.roomId);
    setTableId(place?.tableId);
    setClearedId(undefined);
    setTyped("");
    setIsOpen(false);
    // The button that was tapped is gone, so keyboards go on from the folded one.
    requestAnimationFrame(() =>
      boxRef.current?.querySelector("button")?.focus({ preventScroll: true }),
    );
  }
  /** Lets go of the picked zone while the grower looks for another one. */
  function clear() {
    if (!picked) return;
    setClearedId(picked.id);
    setIsOpen(true);
    pick("");
  }
  function goTo(nextRoomId?: string, nextTableId?: string, isTyping = false) {
    setTyped("");
    setRoomId(nextRoomId);
    setTableId(nextTableId);
    const isElsewhere =
      picked &&
      ((nextRoomId && nextRoomId !== picked.roomId) ||
        (nextTableId && nextTableId !== picked.tableId));
    if (isElsewhere) clear();
    // After Enter, the next step can be typed right away.
    if (isTyping) return;
    // The button that was tapped is gone, so keyboards go on from the new list.
    requestAnimationFrame(() =>
      boxRef.current
        ?.querySelector<HTMLElement>("[data-choices] button")
        ?.focus({ preventScroll: true }),
    );
  }

  const select = (
    <HiddenSelect
      selectRef={selectRef}
      onInvalid={onInvalid}
      name={name}
      value={value}
      choices={choices}
      onPick={onPick}
    />
  );
  const heading = (
    <span id={`${id}-label`} className="text-sm font-medium">
      {label}
    </span>
  );
  const boxProps = {
    ref: boxRef,
    role: "group",
    "aria-labelledby": `${id}-label`,
    className: "flex min-w-0 flex-col gap-2",
  };

  if (picked && !isOpen) {
    return (
      <div {...boxProps}>
        {heading}
        {select}
        <button
          type="button"
          id={`${id}-button`}
          aria-labelledby={`${id}-label ${id}-button`}
          aria-expanded={false}
          onClick={() => {
            // It can have been picked from outside since.
            setRoomId(picked.roomId);
            setTableId(picked.tableId);
            setIsOpen(true);
          }}
          className={`${inputClass} flex items-center justify-between gap-2 text-left`}
        >
          <span className="wrap-anywhere">{picked.name}</span>
          <span aria-hidden className="text-xs">
            ▾
          </span>
        </button>
      </div>
    );
  }

  const isTyping = typed.trim() !== "";
  const found = findPlaces(rooms, places, { roomId: room?.id, tableId: table?.id }, typed);
  const open = (f: Found, isTyped = false) =>
    f.zoneId ? choose(f.zoneId) : goTo(f.roomId, f.tableId, isTyped);
  const grid = table && gridOf(table.zones.map((z) => z.spot ?? z.label));

  return (
    <div {...boxProps}>
      {heading}
      {select}
      {(picked ?? cleared) && (
        <button
          type="button"
          onClick={() => choose((picked ?? cleared)!.id)}
          className="self-start text-left text-sm underline wrap-anywhere"
        >
          Keep {(picked ?? cleared)!.name}
        </button>
      )}
      <input
        type="text"
        aria-label={`Type to find: ${label}`}
        placeholder={!room ? "Type a room" : !table ? "Type a table" : "Type a zone"}
        autoComplete="off"
        autoCorrect="off"
        value={typed}
        onChange={(e) => {
          // Not a change to the form by itself: only a pick, or letting go of one, is.
          e.stopPropagation();
          setTyped(e.target.value);
          if (e.target.value.trim()) clear();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          // Never saves the form. Only picks a zone if it's clear which one.
          e.preventDefault();
          const taken = enterTakes(found, typed);
          if (taken) open(taken, true);
        }}
        className={inputClass}
      />

      {isTyping ? (
        <>
          <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
            {found.slice(0, MAX_FOUND).map((f) => (
              <button
                key={f.zoneId ?? f.tableId ?? f.roomId}
                type="button"
                onClick={() => open(f)}
                className={choiceClass}
              >
                {f.name}
                {f.spot && <span className="text-xs opacity-75"> (spot {f.spot})</span>}
                {foundNote(f)}
              </button>
            ))}
          </div>
          {found.length === 0 && <p className="text-sm text-zinc-500">Nothing matches.</p>}
          {found.length > MAX_FOUND && (
            <p className="text-sm text-zinc-500">
              {found.length - MAX_FOUND} more. Keep typing to find yours.
            </p>
          )}
        </>
      ) : (
        <>
          {room && (rooms.length > 1 || (table && room.tables.length > 1)) && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {rooms.length > 1 && (
                <button type="button" onClick={() => goTo()} className="px-1 underline">
                  ‹ All rooms
                </button>
              )}
              {table && room.tables.length > 1 && (
                <button
                  type="button"
                  onClick={() => goTo(room.id)}
                  className="px-1 text-left underline wrap-anywhere"
                >
                  ‹ {room.name}
                </button>
              )}
            </div>
          )}
          <p className="text-sm text-zinc-600 wrap-anywhere dark:text-zinc-400">
            {!room
              ? "Pick a room"
              : !table
                ? `Pick a table in ${room.name}`
                : `Pick a zone on ${room.name} · ${table.name}`}
            {table && use && ". Shows what's in each zone now."}
          </p>
          {!room && (
            <div data-choices className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto">
              {rooms.map((r) => (
                <button key={r.id} type="button" onClick={() => goTo(r.id)} className={choiceClass}>
                  {r.name}
                  {space(r.tables.flatMap((t) => t.zones))}
                </button>
              ))}
            </div>
          )}
          {room && !table && (
            <div data-choices className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto">
              {room.tables.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => goTo(room.id, t.id)}
                  className={choiceClass}
                >
                  {t.name}
                  {space(t.zones)}
                </button>
              ))}
            </div>
          )}
          {table && (
            // Laid out like the table itself: a row of zones per row, scrolling sideways if it's long.
            <div data-choices className="max-h-80 overflow-auto">
              <div
                className={
                  grid ? `grid gap-2 ${use ? "" : "w-max"}` : "flex flex-wrap items-stretch gap-2"
                }
                style={
                  grid && {
                    // Fixed widths with names in them, so a long one is cut off, not the grid stretched.
                    gridTemplateColumns: `repeat(${grid.columns}, ${use ? `minmax(${table.zones.some((z) => z.spot) ? "5.5rem" : "3.5rem"}, 6rem)` : "minmax(3rem, auto)"})`,
                  }
                }
              >
                {table.zones.map((z) => (
                  <button
                    key={z.id}
                    type="button"
                    aria-pressed={z.id === value}
                    aria-label={use && zoneAria(z.label, use[z.id], hereBatchId, alsoPicked?.[z.id])}
                    onClick={() => choose(z.id)}
                    className={`rounded border border-zinc-300 text-center dark:border-zinc-700 ${use ? "px-1 py-1.5" : "px-2 py-2"} ${use && !grid ? "w-20" : ""} ${z.id === value ? pickedClass : use?.[z.id] || alsoPicked?.[z.id] ? usedClass : ""}`}
                  >
                    {use ? (
                      <>
                        <span className="block font-medium wrap-anywhere">{z.label}</span>
                        <InZone batches={use[z.id]} hereBatchId={hereBatchId} isAlsoPicked={alsoPicked?.[z.id] !== undefined} />
                      </>
                    ) : (
                      z.label
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {isMissing && !picked && <p className="text-sm text-red-600">Pick a zone.</p>}
    </div>
  );
}

/** What a zone's button reads out: every batch, since the button itself only has room for one. */
function zoneAria(label: string, batches: ZoneBatch[] | undefined, hereBatchId?: string, also?: string[]): string {
  const isHere = batches?.some((b) => b.id === hereBatchId);
  return `${label}, ${inZoneText(batches)}${isHere ? " (here now)" : ""}${alsoText(also)}`;
}

/** ", also picked for Jan clones B", or nothing. */
const alsoText = (names: string[] = []) => (names.length > 0 ? `, also picked for ${names.join(" and ")}` : "");

/**
 * What's in a zone, in a narrow button: the strain cut off if it's long, but never the pheno's
 * number, since in a pheno hunt a whole table is one strain. The plants are all of them together (T235).
 */
function InZone({ batches = [], hereBatchId, isAlsoPicked }: { batches?: ZoneBatch[]; hereBatchId?: string; isAlsoPicked: boolean }) {
  const also = isAlsoPicked && <span className="block">picked too</span>;
  if (batches.length === 0) return <span className="block text-xs">{also || "empty"}</span>;
  const more = batches.length > 1 ? ` +${batches.length - 1}` : "";
  if (batches.some((b) => b.id === hereBatchId)) {
    return (
      <span className="block text-xs">
        here now{more}
        {more && <span className="block">{plantCountLabel(plantTotal(batches))}</span>}
        {also}
      </span>
    );
  }
  const [first] = batches;
  return (
    <span className="block text-xs">
      <span className="block truncate">{first.strainName}</span>
      <span className="block">
        #{first.phenoNumber}
        {more}
      </span>
      <span className="block">{plantCountLabel(plantTotal(batches))}</span>
      {first.isDried && <span className="block">put away</span>}
      {also}
    </span>
  );
}
