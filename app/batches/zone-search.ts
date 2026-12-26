// Finding a zone in the picker by typing (T100). Plain functions, so they're tested without a browser.

import { zoneName } from "../rooms/zone-names";
import type { RoomOption } from "./batch-form";
import { searchable } from "./batch-view";

/** A zone with where it is and its full name, e.g. "Flower room 1 · Table 2 · A1". */
export type ZonePlace = { id: string; label: string; name: string; roomId: string; tableId: string };

/** Every zone of these rooms, in the order the rooms page lists them. */
export function zonePlaces(rooms: RoomOption[]): ZonePlace[] {
  return rooms.flatMap((room) =>
    room.tables.flatMap((table) =>
      table.zones.map((z) => ({
        id: z.id,
        label: z.label,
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

/**
 * The zones that have every word typed in their room, table or label, in any order. The ones with
 * the words next to each other in that order come first, so "bench 2" lists Bench 2 before
 * "Room 2 · Bench 1". A number alone isn't looked for in a label like A1, or "bench 1 a1" would
 * also find A1 on Bench 2.
 */
export function findZones(places: ZonePlace[], typed: string): ZonePlace[] {
  const phrase = plain(typed);
  if (!phrase) return [];
  const words = phrase.split(" ");
  const found = places.flatMap((place) => {
    const name = plain(place.name);
    const label = plain(place.label);
    const noLabel = /^\d+$/.test(label) ? name : name.slice(0, name.length - label.length);
    const isMatch = words.every((w) => has(/^\d+$/.test(w) ? noLabel : name, w));
    return isMatch ? [{ place, isPhrase: has(name, phrase) }] : [];
  });
  return [...found.filter((f) => f.isPhrase), ...found.filter((f) => !f.isPhrase)].map(
    (f) => f.place,
  );
}
