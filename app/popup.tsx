"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * A button that opens a small window over the page (T303), closed by its Close button, Escape, a
 * tap outside it, or picking a link in it.
 */
export function Popup({
  label,
  title,
  className,
  onPick,
  children,
}: {
  label: ReactNode;
  title: string;
  className: string;
  onPick?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Next keeps a page that was left, and one left with this open would come back with nothing on it
  // to tap. A layout effect, and the element read now: the ref is empty by the time it's hidden.
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);

  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => ref.current?.showModal()} className={className}>
        {label}
      </button>
      <dialog
        ref={ref}
        aria-label={title}
        onClick={(e) => {
          const isLink = !!(e.target as Element).closest("a");
          if (isLink) onPick?.();
          // The dialog itself is only hit outside the box that fills it.
          if (isLink || e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto max-h-[85dvh] w-[calc(100%-3rem)] max-w-sm overflow-y-auto rounded-lg border border-zinc-200 bg-background text-foreground backdrop:bg-black/50 dark:border-zinc-700"
      >
        <div className="flex flex-col gap-2 p-4">
          <h2 className="text-lg font-medium">{title}</h2>
          {children}
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="self-end rounded border border-zinc-300 px-4 py-2 dark:border-zinc-700"
          >
            Close
          </button>
        </div>
      </dialog>
    </>
  );
}
