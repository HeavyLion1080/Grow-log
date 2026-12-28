"use client";

import Link from "next/link";
import { useCallback, useState, type ReactNode } from "react";
import { EstimatedTag } from "../batches/estimated-tag";
import { tagClass } from "../batches/tag-class";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { tapLinkClass } from "../tap-size";
import { compareRows, profileRows, type ProfileBatch, type Row } from "./pheno-profile";

/** "2 from seed, 1 from clone": the first run from seed is often slower than the ones after it. */
function startedFrom(batches: ProfileBatch[]): string {
  const seed = batches.filter((b) => b.history.some((e) => e.type === "sown")).length;
  const clone = batches.length - seed;
  return [seed > 0 && `${seed} from seed`, clone > 0 && `${clone} from clone`].filter(Boolean).join(", ");
}

function Value({ row }: { row: Row }) {
  return (
    <>
      {row.value}
      {row.isEstimated && <EstimatedTag />}
      {row.from && <span className="block text-sm text-zinc-500">{row.from}</span>}
      {row.tags?.map((t) => (
        <span key={t} className={`${tagClass} mr-1`}>
          {t}
        </span>
      ))}
    </>
  );
}

/** What one pheno does on average, over all its batches (T30). */
export function ProfileList({ batches }: { batches: ProfileBatch[] }) {
  // Empty on the server, which doesn't know the device's day or time zone.
  const today = useToday();
  if (!today) return <p className="text-zinc-500">Working it out…</p>;
  const rows = profileRows(batches, { today, timeZone: deviceTimeZone() });
  if (rows.length === 0) return <p className="text-zinc-500">Nothing to average yet.</p>;
  return (
    <>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        From {batches.length} {batches.length === 1 ? "batch" : "batches"}: {startedFrom(batches)}.
      </p>
      <dl className="flex flex-col gap-3">
        {rows.map((row) => (
          <div key={row.key}>
            <dt className="text-sm font-medium">{row.name}</dt>
            <dd>
              <Value row={row} />
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export type Compared = { id: string; name: string; mark: string; batches: ProfileBatch[] };

/** Phenos side by side, one column each (T30). */
export function CompareTable({ phenos }: { phenos: Compared[] }) {
  const today = useToday();
  if (!today) return <p className="text-zinc-500">Working it out…</p>;
  const clock = { today, timeZone: deviceTimeZone() };
  const rows = compareRows(phenos.map((p) => profileRows(p.batches, clock)));
  return (
    <SideBySide
      label="Phenos side by side"
      heads={phenos.map((p) => ({
        id: p.id,
        head: (
          <>
            <Link href={`/phenos/${p.id}`} className={`${tapLinkClass} font-medium`}>
              {p.name}
            </Link>
            <span className="block text-sm text-zinc-500">
              {[p.mark, startedFrom(p.batches)].filter(Boolean).join(" · ")}
            </span>
          </>
        ),
      }))}
      rows={rows.map(({ key, name, cells }) => ({
        key,
        name,
        cells: cells.map((cell, i) => (cell ? <Value key={i} row={cell} /> : <span key={i} className="text-zinc-500">–</span>)),
      }))}
    />
  );
}

/** A column for each, and a row for each thing that's compared. Scrolls sideways in its own box when it's too wide, and says so (T301). */
export function SideBySide({ label, heads, rows }: {
  label: string;
  heads: { id: string; head: ReactNode }[];
  rows: { key: string; name: string; cells: ReactNode[] }[];
}) {
  const [isCut, setIsCut] = useState(false);
  // The table too: its own width changes with what's in it.
  const watchWidth = useCallback((box: HTMLDivElement) => {
    const observer = new ResizeObserver(() => setIsCut(box.scrollWidth > box.clientWidth));
    observer.observe(box);
    observer.observe(box.querySelector("table")!);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      {isCut && <p className="text-sm text-zinc-600 dark:text-zinc-400">Scroll sideways to see all {heads.length}.</p>}
      {/* Focusable, so it can be scrolled with a keyboard too. */}
      <div ref={watchWidth} className="overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
        <table className="w-full border-collapse text-left align-top">
          <thead>
            <tr>
              {heads.map(({ id, head }) => (
                <th key={id} scope="col" className="min-w-24 pr-4 pb-3 align-top font-normal">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          {rows.map((row) => (
            <tbody key={row.key} className="border-t border-zinc-200 dark:border-zinc-800">
              {/* Above its numbers, so two phenos fit on a phone. */}
              <tr>
                <th scope="rowgroup" colSpan={heads.length} className="pt-2 text-sm font-medium">
                  {/* Stays in view when the numbers are scrolled sideways (T301). */}
                  <span className="sticky left-0 inline-block">{row.name}</span>
                </th>
              </tr>
              <tr>
                {row.cells.map((cell, i) => (
                  <td key={heads[i].id} className="pr-4 pb-2 align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            </tbody>
          ))}
        </table>
        {rows.length === 0 && <p className="text-zinc-500">Nothing to compare yet.</p>}
      </div>
    </>
  );
}
