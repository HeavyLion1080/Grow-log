// Finding a room, table or zone in the picker by typing (T100). Plain functions, so they're tested without a browser.

import { tableName, zoneName } from "../rooms/zone-names";
import type { RoomOption } from "./batch-form";
import { searchable } from "./batch-view";

/** A zone with where it is and its full name, e.g. "Flower room 1 · Table 2 · A1". */
export type ZonePlace = { id: string; label: string; /** Where it is in the grid, if its label says something else (T265). */ spot?: string; name: string; roomId: string; tableId: string };

/**
 * The rooms, tables and zones that can be picked: no hidden ones (T65, T68), or tables and rooms with
 * nothing left. `keep` are zones to leave in anyway, e.g. since a batch stands there.
 */
export function pickable(rooms: RoomOption[], keep?: ReadonlySet<string>): RoomOption[] {
  return rooms.flatMap((room) => {
    const tables = room.tables.flatMap((table) => {
      const zones = table.zones.filter((z) => !z.isHidden || keep?.has(z.id));
      return zones.length > 0 ? [{ ...table, zones }] : [];
    });
    return tables.length > 0 ? [{ ...room, tables }] : [];
  });
}

/** Every zone of these rooms, in the order the rooms page lists them. */
export function zonePlaces(rooms: RoomOption[]): ZonePlace[] {
  return rooms.flatMap((room) =>
    room.tables.flatMap((table) =>
      table.zones.map((z) => ({
        id: z.id,
        label: z.label,
        ...(z.spot && z.spot !== z.label && { spot: z.spot }),
        name: zoneName(room.name, table.name, z.label),
        roomId: room.id,
        tableId: table.id,
      })),
    ),
  );
}

/** Words only, so "Flower room 1 · Bench 2" is "flower room 1 bench 2". */
function plain(text: string): string {
  return searchable(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** True if `text` has `words`, never cutting a number in half: "a1" isn't in "a10", or "2" in "12". */
function has(text: string, words: string): boolean {
  const start = /^\d/.test(words) ? "(?<!\\d)" : "";
  const end = /\d$/.test(words) ? "(?!\\d)" : "";
  // Only letters, numbers and spaces are left in it, so nothing needs escaping.
  return new RegExp(`${start}${words}${end}`, "u").test(text);
}

/** True if every word typed is in the text, in any order. Nothing typed is in every text. */
export function hasWords(text: string, typed: string): boolean {
  const all = plain(text);
  return plain(typed).split(" ").every((word) => has(all, word));
}

type Named = { name: string; /** The end of the name, if it's a zone's label. */ label?: string; spot?: string };

/**
 * The places that have every word typed in their name, in any order. The ones with the words next to
 * each other in that order come first, so "bench 2" lists Bench 2 before "Room 2 · Bench 1". A
 * number alone isn't looked for in a label like A1, or "bench 1 a1" would also find A1 on Bench 2.
 * A zone the grower gave another label is found by its spot too, after what's found by name (T265).
 */
function matching<T extends Named>(places: T[], typed: string): T[] {
  const phrase = plain(typed);
  if (!phrase) return [];
  const words = phrase.split(" ");
  const find = (place: T, name: string, label: string) => {
    const noLabel = /^\d+$/.test(label) ? name : name.slice(0, name.length - label.length);
    const isMatch = words.every((w) => has(/^\d+$/.test(w) ? noLabel : name, w));
    return isMatch ? [{ place, rank: has(name, phrase) ? 0 : 1 }] : [];
  };
  return places
    .flatMap((place) => {
      const { name, label = "", spot } = place;
      const found = find(place, plain(name), plain(label));
      if (found.length > 0 || !spot) return found;
      const atSpot = `${name.slice(0, name.length - label.length)}${spot}`;
      return find(place, plain(atSpot), plain(spot)).map((f) => ({ ...f, rank: f.rank + 2 }));
    })
    .sort((a, b) => a.rank - b.rank)
    .map((f) => f.place);
}

/** The zones found by room, table and label. */
export function findZones(places: ZonePlace[], typed: string): ZonePlace[] {
  return matching(places, typed);
}

/** Something to tap in the picker: a room or table to open, or a zone to pick. */
export type Found = { name: string; roomId: string; tableId?: string; zoneId?: string; spot?: string; /** Found by its label or spot on the open table. */ isOnTable?: true };

/**
 * What typing finds, one step at a time like tapping does: rooms first, then the open room's tables,
 * then the open table's zones. So "apt" lists only the rooms with "apt" in their name. If nothing
 * fits that step, it looks at the next one, and then everywhere, so "apt flower table 1 a2" still
 * goes straight to the zone.
 */
export function findPlaces(
  rooms: RoomOption[],
  places: ZonePlace[],
  open: { roomId?: string; tableId?: string },
  typed: string,
): Found[] {
  if (!plain(typed)) return [];
  const asZone = ({ id, name, roomId, tableId, spot }: ZonePlace): Found => ({
    name,
    spot,
    roomId,
    tableId,
    zoneId: id,
  });
  const room = rooms.find((r) => r.id === open.roomId);
  const table = room?.tables.find((t) => t.id === open.tableId);
  const steps: (() => Found[])[] = [
    () => {
      const onTable = places.filter((z) => z.tableId === table?.id);
      const starts = (text = "") => plain(text).startsWith(plain(typed));
      const byLabel = onTable.filter((z) => starts(z.label));
      const bySpot = onTable.filter((z) => starts(z.spot) && !byLabel.includes(z));
      return [...byLabel, ...bySpot].map((z) => ({ ...asZone(z), name: z.label, isOnTable: true as const }));
    },
    () =>
      matching(
        (room?.tables ?? []).map((t) => ({ name: t.name, roomId: room!.id, tableId: t.id })),
        typed,
      ),
    () => {
      if (!room) return [];
      const names = new Map(room.tables.map((t) => [t.id, t.name]));
      const inRoom = places
        .filter((z) => z.roomId === room.id)
        .map((z) => ({ zone: z, name: `${names.get(z.tableId)} ${z.label}`, label: z.label, spot: z.spot }));
      return matching(inRoom, typed).map((m) => asZone(m.zone));
    },
    () => matching(rooms.map((r) => ({ name: r.name, roomId: r.id })), typed),
    () =>
      matching(
        rooms.flatMap((r) =>
          r.tables.map((t) => ({ name: tableName(r.name, t.name), roomId: r.id, tableId: t.id })),
        ),
        typed,
      ),
    () => findZones(places, typed).map(asZone),
  ];
  for (const step of steps) {
    const found = step();
    if (found.length > 0) return found;
  }
  return [];
}

/**
 * What Enter takes: the first room or table, but a zone only if it's the only one found, or its
 * label is just what was typed on the open table, or else its spot. So it never picks a zone the grower didn't mean.
 */
export function enterTakes(found: Found[], typed: string): Found | undefined {
  const [first] = found;
  if (!first?.zoneId || found.length === 1) return first;
  return found.find((f) => plain(f.name) === plain(typed)) ?? found.find((f) => f.isOnTable && f.spot && plain(f.spot) === plain(typed));
}
