"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { batchIdIn, readSpot, wasOpen, type HomeSpot as Spot } from "./home-spot-data";

// Home from a batch's page comes back to the levels that were open, with that batch on screen
// (T184), like "Back to Batches" does on the list (T97, `app/batches/list-link.tsx`). Kept for
// this tab only.

const KEY = "homeSpot";
/** Set by the Home button on that batch's page, so only that way back does it. */
const RETURN_KEY = "homeSpotReturn";

// Storage can be blocked or full. Then Home starts at the top, like on a first visit.
function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {}
}

/** On the page of the batch that was opened on Home. */
function isOnOpened(): boolean {
  const opened = readSpot(read(KEY))?.batchId;
  return opened !== undefined && opened === batchIdIn(window.location.pathname);
}

/** A click that opens a new tab or window leaves this page where it is. */
const staysHere = (e: MouseEvent) => e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0;

/**
 * For the Home button. Tapped on the page of the batch that was opened on Home, Home goes back to
 * its spot. Any other page forgets the spot, so opening that batch from there doesn't.
 */
export function useReturnToSpot() {
  useEffect(() => {
    if (!isOnOpened()) save(KEY, "");
  }, []);
  return (e: MouseEvent) => {
    if (!staysHere(e) && isOnOpened()) save(RETURN_KEY, "1");
  };
}

/** After this long, even a late list doesn't move the page. */
const SETTLE_MS = 5_000;

const levelsIn = (el: Element) => [...el.querySelectorAll<HTMLDetailsElement>("details[data-level]")];

/** The levels around an element, outermost first. */
function levelsAround(el: Element): HTMLDetailsElement[] {
  const found: HTMLDetailsElement[] = [];
  let level = el.closest<HTMLDetailsElement>("details[data-level]");
  while (level) {
    found.unshift(level);
    level = level.parentElement?.closest<HTMLDetailsElement>("details[data-level]") ?? null;
  }
  return found;
}

/** The ring on the row that was come back to, and how long it stays (T202). */
const RING = ["rounded", "outline-2", "outline-offset-4", "outline-amber-500"];
const RING_MS = 2_000;

/** Opens the levels as they were and scrolls to the batch. Returns its row, if it's still there. */
function restore(home: Element, spot: Spot, href: string): Element | null | undefined {
  for (const level of levelsIn(home)) {
    level.open = wasOpen(spot, href, level.dataset.level ?? "") ?? level.open;
  }
  const link = [...home.querySelectorAll("a")].find((a) => batchIdIn(a.pathname) === spot.batchId);
  if (link) {
    // It may be on another table now, whose level was closed.
    for (const level of levelsAround(link)) level.open = true;
    link.scrollIntoView({ block: "center" });
    return link.closest("li");
  }
  // Not on Home any more, e.g. it was archived: to the closest place it was in that's still there.
  const left = [...home.querySelectorAll<HTMLElement>("section[id], [data-level]")].filter((el) =>
    spot.path.includes(el.dataset.level ?? el.id),
  );
  left.at(-1)?.scrollIntoView({ block: "start" });
}

/** Around Home's batches. `href` is the view it shows. */
export function HomeSpot({ href, children }: { href: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  /** Being gone back to, until the grower touches the page. */
  const going = useRef<{ spot: Spot; until: number }>(undefined);
  /** Takes the ring off the row and stops its timer. */
  const unmark = useRef<() => void>(undefined);

  function mark(row: Element) {
    unmark.current?.();
    row.classList.add(...RING);
    const timer = setTimeout(() => unmark.current?.(), RING_MS);
    unmark.current = () => {
      clearTimeout(timer);
      row.classList.remove(...RING);
    };
  }

  function onClick(e: MouseEvent<HTMLDivElement>) {
    const link = (e.target as Element).closest?.("a");
    const batchId = link && batchIdIn(link.pathname);
    if (!link || !batchId || staysHere(e)) return;
    const spot: Spot = {
      href,
      batchId,
      levels: Object.fromEntries(levelsIn(e.currentTarget).map((d) => [d.dataset.level, d.open])),
      path: [link.closest("section")?.id ?? "", ...levelsAround(link).map((d) => d.dataset.level ?? "")],
    };
    save(KEY, JSON.stringify(spot));
  }

  // Next can first show the Home it kept, with the old list, and then the new one, where the batch
  // may be on another table. So it goes there again when the list (`children`) changes.
  useEffect(() => {
    const home = ref.current;
    if (!home) return;
    if (read(RETURN_KEY) === "1") {
      // Once only, so a reload or a later visit starts at the top.
      save(RETURN_KEY, "");
      const spot = readSpot(read(KEY));
      save(KEY, "");
      going.current = spot && { spot, until: Date.now() + SETTLE_MS };
    }
    if (!going.current) return;
    if (Date.now() > going.current.until) going.current = undefined;
    else {
      // Several rows can have the same strain and pheno, so the one come back to is marked.
      const row = restore(home, going.current.spot, href);
      if (row) mark(row);
    }
  }, [href, children]);

  // From then on the page is the grower's: a new list never makes it jump.
  useEffect(() => {
    const stop = () => {
      going.current = undefined;
    };
    const touches = ["pointerdown", "wheel", "touchmove", "keydown"] as const;
    for (const type of touches) window.addEventListener(type, stop, { passive: true });
    return () => {
      for (const type of touches) window.removeEventListener(type, stop);
      // Left before it settled: the next visit, e.g. by way of Rooms, starts at the top. React runs
      // effects twice under `npm run dev`, so there a late list isn't gone to again.
      stop();
      unmark.current?.();
    };
  }, []);

  return (
    <div ref={ref} onClickCapture={onClick} className="flex flex-col gap-8">
      {children}
    </div>
  );
}
