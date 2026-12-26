"use client";

import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { stillTyped } from "../typed-forms";
import { startsFolded } from "./add-fold";

/**
 * The forms that add batches. Opened with a filter in the link, e.g. from a room on Home, they fold
 * to one "Add batch" button, so the batches are in sight first (T208). Hidden, not removed, so
 * nothing in them is lost. `isFolded` is how the server draws them.
 */
export function AddSection({ isFolded, children }: { isFolded: boolean; children: ReactNode }) {
  const [folded, setFolded] = useState(isFolded);
  const typed = useRef(new Set<HTMLFormElement>());

  // On every visit, not only the first: Next keeps a page that was left, with its state, and shows
  // it again for another link. Before it's painted, so the forms don't flash.
  useLayoutEffect(() => {
    const isTyped = stillTyped(typed.current).length > 0;
    setFolded(!isTyped && startsFolded(window.location.search));
  }, []);

  const onTyping = (e: FormEvent) => {
    const form = (e.target as Element).closest("form");
    if (form) typed.current.add(form);
  };

  return (
    <>
      {folded && (
        <button
          type="button"
          onClick={() => setFolded(false)}
          className="min-h-12 self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
        >
          Add batch
        </button>
      )}
      <div hidden={folded} className="w-full" onInputCapture={onTyping} onChangeCapture={onTyping}>
        {children}
      </div>
    </>
  );
}
