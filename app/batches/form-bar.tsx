"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Scrolls its content into view when it appears, or when `on` changes, but only if its top is off
 * the screen or near the bottom of it, so the page doesn't jump for nothing. As wide as its row,
 * unless `isInline`, for a button that sits beside others (T208).
 */
export function KeepInView({
  on,
  isInline = false,
  children,
}: {
  on?: unknown;
  isInline?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const top = ref.current?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > window.innerHeight * 0.6) ref.current?.scrollIntoView({ block: "start" });
  }, [on]);
  return (
    <div ref={ref} className={`flex scroll-mt-4 flex-col ${isInline ? "" : "w-full"}`}>
      {children}
    </div>
  );
}

/**
 * Save and Cancel of a long form (T109), at the bottom of the screen while any of the form is
 * there. `children` are short notes above the buttons. Longer ones scroll, so the bar stays small.
 * For a form with p-3 and rounded corners.
 */
export function FormBar({ children, buttons }: { children?: ReactNode; buttons: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-3 -mb-3 flex flex-col gap-2 rounded-b-lg border-t border-zinc-200 bg-background px-3 py-3 dark:border-zinc-800">
      <div className="flex max-h-28 flex-col gap-1 overflow-y-auto empty:hidden">{children}</div>
      <div className="flex gap-2">{buttons}</div>
    </div>
  );
}
