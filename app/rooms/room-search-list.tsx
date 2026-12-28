"use client";

import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SearchBox } from "../batches/list-controls";
import { hasWords } from "../batches/zone-search";
import { useReloaded } from "../list-reload";

/**
 * The rooms in use, searched in the browser (T303) like the Strains page: the search is only in the
 * page's link, and cards are hidden, not removed, so a half-filled form in one stays. A room that
 * stops matching after a save, e.g. renamed, stays in its place, marked, until the search changes or
 * the grower comes back to the page.
 */
export function RoomSearchList({ rooms }: { rooms: { id: string; text: string; card: ReactNode }[] }) {
  const search = useSearchParams().get("search") ?? "";
  const [seen, setSeen] = useState<{ search: string; ids: Set<string> }>({ search, ids: new Set() });
  const { isReloaded, done } = useReloaded(rooms);
  const shownBefore = seen.search === search && !isReloaded ? seen.ids : new Set<string>();
  const matching = new Set(rooms.filter((r) => hasWords(r.text, search)).map((r) => r.id));
  if (isReloaded) done();
  if (isReloaded || seen.search !== search || [...matching].some((id) => !shownBefore.has(id))) {
    setSeen({ search, ids: new Set([...shownBefore, ...matching]) });
  }

  return (
    <div className="flex flex-col gap-4">
      <SearchBox
        label="Search rooms"
        placeholder="Room, type or table"
        value={search}
        onSearch={(text) =>
          // Not a navigation: the rooms are all here already.
          window.history.replaceState(null, "", window.location.pathname + (text ? `?${new URLSearchParams({ search: text })}` : ""))
        }
      />
      {search && matching.size === 0 && <p className="text-zinc-500">No rooms match.</p>}
      <ul className="flex flex-col gap-3">
        {rooms.map(({ id, card }) => {
          const isStale = !matching.has(id) && shownBefore.has(id);
          return (
            <li
              key={id}
              hidden={!matching.has(id) && !isStale}
              className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
            >
              {isStale && (
                <p className="text-sm text-amber-700 dark:text-amber-500">
                  No longer matches the search. It leaves this list when you change the search or come
                  back to the page.
                </p>
              )}
              {card}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
