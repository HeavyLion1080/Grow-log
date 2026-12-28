"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { announceReload } from "./list-reload";
import { stillTyped } from "./typed-forms";

/**
 * Loads the page's data again on a tap (T277), like in an email app, e.g. on a tablet that stays open.
 * Never by itself: that would keep the database awake all day (Abdul, Dec 28).
 */
export function RefreshButton() {
  const router = useRouter();
  const [isLoading, startTransition] = useTransition();
  const [says, setSays] = useState("");
  // The forms typed in: one only opened can look typed in, e.g. a dropdown that starts on its second choice.
  const [typed] = useState(() => new Set<HTMLFormElement>());
  useEffect(() => {
    const onTyping = (e: Event) => {
      const form = e.target instanceof Element ? e.target.closest("form") : null;
      if (form) typed.add(form);
    };
    document.addEventListener("input", onTyping, true);
    document.addEventListener("change", onTyping, true);
    return () => {
      document.removeEventListener("input", onTyping, true);
      document.removeEventListener("change", onTyping, true);
    };
  }, [typed]);
  useEffect(() => {
    if (!says || isLoading) return;
    const timer = setTimeout(() => setSays(""), 4_000);
    return () => clearTimeout(timer);
  }, [says, isLoading]);
  return (
    <span className="inline-flex items-center gap-x-2">
      <button
        type="button"
        aria-label="Refresh"
        disabled={isLoading}
        onClick={() => {
          if (!navigator.onLine) return setSays("No connection");
          // A reload can close the form it's in.
          // Next keeps pages that were left, hidden, with their forms.
          if (stillTyped([...typed].filter((f) => f.getClientRects().length > 0)).length > 0) return setSays("Save or clear what you typed first");
          setSays("Up to date");
          announceReload();
          startTransition(() => router.refresh());
        }}
        className="disabled:opacity-50"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`mx-auto size-5 ${isLoading ? "motion-safe:animate-spin" : ""}`}>
          <path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" />
        </svg>
      </button>
      <span role="status" className="text-sm text-zinc-600 dark:text-zinc-400">{isLoading ? "Loading…" : says}</span>
    </span>
  );
}
