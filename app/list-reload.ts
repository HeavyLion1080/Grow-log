"use client";

import { useEffect, useRef, useState } from "react";

// ReloadOnReturn is on the page, and the list that has to know about a reload is further down, under
// a server component, so a window event is how one tells the other (T167).

const EVENT = "reloadonreturn";

/** Says the page is about to load again because the grower came back to it. */
export function announceReload() {
  window.dispatchEvent(new Event(EVENT));
}

/**
 * True on the first draw with new `data` after such a reload, so a list can let go of the cards it
 * only kept until the grower saw what a save did (T90). Call `done` once that's handled. Not on the
 * reload after a save, and a form sent before the new data is there cancels it, so what that save
 * says stays on screen until the next return.
 */
export function useReloaded(data: unknown): { isReloaded: boolean; done: () => void } {
  /** The data shown when the reload started. */
  const [from, setFrom] = useState<{ data: unknown }>();
  const shown = useRef(data);
  useEffect(() => {
    shown.current = data;
  }, [data]);
  useEffect(() => {
    const onReload = () => setFrom({ data: shown.current });
    const onSubmit = () => setFrom(undefined);
    window.addEventListener(EVENT, onReload);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      window.removeEventListener(EVENT, onReload);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, []);
  return { isReloaded: from !== undefined && from.data !== data, done: () => setFrom(undefined) };
}
