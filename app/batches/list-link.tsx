"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { tapLinkClass } from "../tap-size";

// "Back to Batches" returns to the list as the grower left it (T90), since the app on an iPhone's
// home screen has no back button. The list's filters are in its link, so only that is kept, for
// this tab. It's saved when a batch is opened from the list, and forgotten on Home and the weighing
// screen, so a batch opened from there never leads back to an old filter. It also goes back to the
// batch that was opened (T97), since on a phone the list is long.

const KEY = "batchListQuery";
/** The batch last opened from the list. */
const OPENED_KEY = "batchListOpened";
/** Set by "Back to Batches", so only that way back scrolls to the batch, not Home > Batches. */
const RETURN_KEY = "batchListReturn";

// Storage can be blocked or full. Then the link just goes to the whole list.
function read(key = KEY): string {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function save(query: string, key = KEY) {
  try {
    sessionStorage.setItem(key, query);
  } catch {}
}

/** The ID of a batch's card on the list, to scroll back to it. */
export function cardId(batchId: string): string {
  return `batch-${batchId}`;
}

const neverChanges = () => () => {};

/** The way back from a batch's page to the list, with the filters it was opened from. */
export function BackToBatches() {
  const query = useSyncExternalStore(neverChanges, read, () => "");
  return (
    <Link href={`/batches${query}`} onClick={() => save("1", RETURN_KEY)} className={`${tapLinkClass} text-sm`}>
      Back to Batches
    </Link>
  );
}

/** Around the list: opening a batch from anywhere in it saves the list's filters for the way back. */
export function RememberListView({ children }: { children: ReactNode }) {
  // Read on the tap, not in an effect: a page Next keeps hidden sees the next page's link.
  function onClick(e: MouseEvent) {
    const link = (e.target as Element).closest?.("a");
    if (link?.pathname.startsWith("/batches/")) {
      save(window.location.search);
      save(link.pathname.slice("/batches/".length), OPENED_KEY);
    }
  }

  // Back from a batch's page: its card goes to the middle of the screen. Once only, so a reload or
  // a later visit starts at the top.
  useEffect(() => {
    if (read(RETURN_KEY) !== "1") return;
    save("", RETURN_KEY);
    const card = document.getElementById(cardId(read(OPENED_KEY)));
    // Under Dried batches, which start folded. React updates the list during the click.
    if (card?.dataset.folded === "dried") {
      document.querySelector<HTMLElement>('[data-unfold="dried"]')?.click();
    }
    if (!card || card.hidden) return;
    // Under Split or Archived batches, which start folded.
    const folded = card.closest("details");
    if (folded) folded.open = true;
    card.scrollIntoView({ block: "center" });
  }, []);

  // `contents`: only here for the taps, so what's inside lays out as if this weren't there.
  return (
    <div className="contents" onClickCapture={onClick}>
      {children}
    </div>
  );
}

/** Also for the menu of pages (T303), which leaves the list for good. */
export function forgetListView() {
  save("");
  save("", RETURN_KEY);
}

/** On a page that also links to batches: from there, "Back to Batches" goes to the whole list. */
export function ForgetListView() {
  useEffect(forgetListView, []);
  return null;
}
