"use client";

import { useEffect, useSyncExternalStore } from "react";

// Home's view is only in its link (T182a), and the app on an iPhone's home screen has no back
// button, so the Home button on other pages goes back to the view the grower was on, for this
// tab. Like the Batches list's way back (`app/batches/list-link.tsx`), with its own key.

const KEY = "homeHref";
/** Sent after saving, so a page Next keeps hidden updates its Home button too. */
const EVENT = "homehrefchange";

// Storage can be blocked or full. Then Home starts on its first view.
function read(): string {
  try {
    return sessionStorage.getItem(KEY) || "/";
  } catch {
    return "/";
  }
}

/** On Home: keeps the view it shows, e.g. "/?then=strain". */
export function RememberHomeView({ href }: { href: string }) {
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, href);
    } catch {}
    window.dispatchEvent(new Event(EVENT));
  }, [href]);
  return null;
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

/** Where the Home button goes: the view last shown on Home in this tab, or "/". */
export function useHomeHref(): string {
  return useSyncExternalStore(subscribe, read, () => "/");
}
