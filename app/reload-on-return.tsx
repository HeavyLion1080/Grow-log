"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { announceReload } from "./list-reload";
import { stillTyped } from "./typed-forms";

/** Shorter trips away don't load the page again: a glance at another app shouldn't cost data. */
const MIN_AWAY_MS = 5_000;

/**
 * Loads the page's data again when the grower comes back to the tab or the home-screen app, so a
 * change made on another device shows without a reload (T49). The day numbers already follow the
 * clock by themselves (`useToday`). On home, a batch's page and the weighing screen (T156), and the
 * Batches list and the room pages (T167).
 *
 * A reload keeps what's typed in a form that stays on the page, but a form can go: a weighing
 * screen row someone else weighed turns into "done". So it waits while a form holds typing that
 * wasn't saved, says so, and reloads once it's saved or cleared. Forms typed in are noted from their
 * `input` and `change` events, and stop counting once they're closed or their boxes are back as they
 * were drawn. A zone, strain or pheno picked in a form is seen too (`app/batches/hidden-select.tsx`).
 * Other picks made with a button, and text boxes the page controls, aren't: a reload only loses those if the form itself goes, e.g. the batch was archived on another phone,
 * whose save would be refused.
 *
 * The reload right on return is announced, so the Batches list lets go of the cards it only kept
 * after a save (`useReloaded`). The one that waited for a save isn't, or that save's own message
 * would go with its card.
 */
export function ReloadOnReturn() {
  const router = useRouter();
  const [isWaiting, setIsWaiting] = useState(false);
  useEffect(() => {
    const typed = new Set<HTMLFormElement>();
    /** The forms still holding typing, with the rest let go. */
    const prune = () => {
      const left = stillTyped(typed);
      typed.clear();
      for (const form of left) typed.add(form);
      return left.length;
    };
    // While it waits, it looks again every few seconds, and reloads once the typing was saved or
    // cleared, so the grower doesn't have to leave and come back.
    let timer: ReturnType<typeof setInterval> | undefined;
    const stopWaiting = () => {
      clearInterval(timer);
      timer = undefined;
      setIsWaiting(false);
    };
    const onTyping = (e: Event) => {
      const form = e.target instanceof Element ? e.target.closest("form") : null;
      if (form) typed.add(form);
    };
    let leftAt = 0;
    const onChange = () => {
      if (document.visibilityState === "hidden") {
        leftAt = Date.now();
        return;
      }
      if (!leftAt || Date.now() - leftAt < MIN_AWAY_MS) return;
      if (prune() === 0) {
        // It may still say it's waiting, from before the page was left.
        stopWaiting();
        announceReload();
        router.refresh();
        return;
      }
      setIsWaiting(true);
      timer ??= setInterval(() => {
        if (prune() > 0) return;
        stopWaiting();
        router.refresh();
      }, 2_000);
    };
    document.addEventListener("input", onTyping, true);
    document.addEventListener("change", onTyping, true);
    document.addEventListener("visibilitychange", onChange);
    return () => {
      document.removeEventListener("input", onTyping, true);
      document.removeEventListener("change", onTyping, true);
      document.removeEventListener("visibilitychange", onChange);
      // Next keeps a page that was left, with what it showed, so the notice would still be there.
      stopWaiting();
    };
  }, [router]);
  if (!isWaiting) return null;
  return (
    // Stays on screen while scrolling, e.g. down a room's rows on the weighing screen.
    <p className="sticky top-0 z-10 rounded bg-amber-50 p-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">
      Not updated with changes from other devices yet, so what you typed isn&apos;t lost. It updates
      once that&apos;s saved or cleared.
    </p>
  );
}
