"use client";

import { useRef, type ReactNode } from "react";

/**
 * Links to places further down the page, folded to one line until opened (T208). It closes on the
 * tap, before the browser jumps, so the page doesn't shift after it. Not one of Home's levels
 * (`data-level`), so coming back from a batch doesn't open it again.
 */
export function JumpLinks({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={ref}
      onClick={(e) => {
        if ((e.target as Element).closest("a") && ref.current) ref.current.open = false;
      }}
    >
      <summary className="cursor-pointer text-sm">{label}</summary>
      <nav aria-label={label} className="flex flex-wrap gap-x-4">
        {children}
      </nav>
    </details>
  );
}
