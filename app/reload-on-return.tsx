"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Shorter trips away don't load the page again: a glance at another app shouldn't cost data. */
const MIN_AWAY_MS = 15_000;

/**
 * Loads the page's data again when the grower comes back to the tab or the home-screen app, so a
 * change made on another device shows without a reload (T49). The day numbers already follow the
 * clock by themselves (`useToday`). Only on the home page, which has no forms that could lose what
 * was typed.
 */
export function ReloadOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let leftAt = 0;
    const onChange = () => {
      if (document.visibilityState === "hidden") {
        leftAt = Date.now();
      } else if (leftAt && Date.now() - leftAt >= MIN_AWAY_MS) {
        router.refresh();
      }
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [router]);
  return null;
}
