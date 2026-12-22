"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { stillTyped } from "./typed-forms";

/** Shorter trips away don't load the page again: a glance at another app shouldn't cost data. */
const MIN_AWAY_MS = 5_000;

/**
 * Loads the page's data again when the grower comes back to the tab or the home-screen app, so a
 * change made on another device shows without a reload (T49). The day numbers already follow the
 * clock by themselves (`useToday`). On home, a batch's page and the weighing screen (T156).
 *
 * A reload keeps what's typed in a form that stays on the page, but a form can go: a weighing
 * screen row someone else weighed turns into "done". So it waits while a form holds typing that
 * wasn't saved, and says so. Forms typed in are noted from their `input` and `change` events, and
 * stop counting once they're closed or their boxes are back as they were drawn. Picks made with a
 * button, and boxes the page controls, aren't seen that way: a reload only loses those if the
 * form itself goes, e.g. the batch was archived on another phone, whose save would be refused.
 */
export function ReloadOnReturn() {
  const router = useRouter();
  const [isWaiting, setIsWaiting] = useState(false);
  useEffect(() => {
    const typed = new Set<HTMLFormElement>();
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
      const left = stillTyped(typed);
      typed.clear();
      for (const form of left) typed.add(form);
      setIsWaiting(left.length > 0);
      if (left.length === 0) router.refresh();
    };
    document.addEventListener("input", onTyping, true);
    document.addEventListener("change", onTyping, true);
    document.addEventListener("visibilitychange", onChange);
    return () => {
      document.removeEventListener("input", onTyping, true);
      document.removeEventListener("change", onTyping, true);
      document.removeEventListener("visibilitychange", onChange);
    };
  }, [router]);
  if (!isWaiting) return null;
  return (
    <p className="text-sm text-amber-700 dark:text-amber-500">
      Not updated with changes from other devices, so what you typed isn&apos;t lost. Save or clear
      it, then leave and come back, or reload the page.
    </p>
  );
}
