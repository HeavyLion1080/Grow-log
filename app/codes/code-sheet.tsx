"use client";

import { useState, useSyncExternalStore } from "react";
import { qrCode } from "./qr";

export type Label = { id: string; path: string; name: string; lines: string[] };

/** The code itself, black on white in dark mode too, with the empty edge scanners need. */
function Code({ text }: { text: string }) {
  const rows = qrCode(text);
  const size = rows.length + 8;
  const path = rows.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" aria-hidden className="size-28 shrink-0">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

const noChange = () => () => {};

/** Labels to print on a normal printer (T138). Tapping one leaves it out. */
export function CodeSheet({ labels, address }: { labels: Label[]; /** The app's set address. Without one, codes open the address this page is on. */ address?: string }) {
  const [left, setLeft] = useState<string[]>([]);
  // Empty on the server, which doesn't know it.
  const here = useSyncExternalStore(noChange, () => window.location.origin, () => "");
  const base = address ?? here;
  const count = labels.filter((l) => !left.includes(l.id)).length;
  if (!base) return null;
  return (
    <>
      <div className="flex flex-col gap-3 print:hidden">
        {!address && (
          <p role="note" className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
            Don&apos;t put these up yet. The app&apos;s web address is going to change, and codes printed now would stop working. You can
            print one to try it.
          </p>
        )}
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Tap a label to leave it out. Print at 100%, not smaller.</p>
        <button type="button" disabled={count === 0} onClick={() => window.print()} className="min-h-12 self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
          Print {count === 1 ? "1 label" : `${count} labels`}
        </button>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 print:grid-cols-2 print:gap-0">
        {labels.map((l) => {
          const isLeft = left.includes(l.id);
          return (
            <li key={l.id} className={`break-inside-avoid ${isLeft ? "print:hidden" : ""}`}>
              <button
                type="button"
                aria-pressed={!isLeft}
                onClick={() => setLeft(isLeft ? left.filter((id) => id !== l.id) : [...left, l.id])}
                className={`flex h-full w-full items-center gap-2 border border-dashed border-zinc-400 bg-white p-1 text-left text-black ${isLeft ? "opacity-30" : ""}`}
              >
                <Code text={`${base}${l.path}`} />
                <span className="flex min-w-0 flex-col wrap-anywhere">
                  <span className="text-lg font-bold">{l.name}</span>
                  {l.lines.map((line) => (
                    <span key={line} className="text-sm">{line}</span>
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
