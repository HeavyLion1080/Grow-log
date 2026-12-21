"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { navLinkClass } from "../home-link";

// "Back to Batches" returns to the list as the grower left it (T90), since the app on an iPhone's
// home screen has no back button. The list's filters are in its link, so only that is kept, for
// this tab. It's saved when a batch is opened from the list, and forgotten on Home and the weighing
// screen, so a batch opened from there never leads back to an old filter.

const KEY = "batchListQuery";

// Storage can be blocked or full. Then the link just goes to the whole list.
function read(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

function save(query: string) {
  try {
    sessionStorage.setItem(KEY, query);
  } catch {}
}

const neverChanges = () => () => {};

/** The way back from a batch's page to the list, with the filters it was opened from. */
export function BackToBatches() {
  const query = useSyncExternalStore(neverChanges, read, () => "");
  return (
    <Link href={`/batches${query}`} className={navLinkClass}>
      Back to Batches
    </Link>
  );
}

/** Around the list: opening a batch from anywhere in it saves the list's filters for the way back. */
export function RememberListView({ children }: { children: ReactNode }) {
  // Read on the tap, not in an effect: a page Next keeps hidden sees the next page's link.
  function onClick(e: MouseEvent) {
    const link = (e.target as Element).closest?.("a");
    if (link?.pathname.startsWith("/batches/")) save(window.location.search);
  }
  return <div onClickCapture={onClick}>{children}</div>;
}

/** On a page that also links to batches: from there, "Back to Batches" goes to the whole list. */
export function ForgetListView() {
  useEffect(() => save(""), []);
  return null;
}
