import Link from "next/link";
import { formatCalendarDay } from "../batches/format-day";
import { tapLinkClass } from "../tap-size";
import { EditSeeds, RemoveSeeds } from "./breeding-forms";
import { feminizedHints, lotStats, type Seedling, type SeedLot } from "./crosses";

/** One lot of seeds (T120): how many are left and where, and how the popped ones did. */
export function LotView({ lot, popped, isFeminized, crossHref }: { lot: SeedLot; popped: Seedling[]; isFeminized: boolean | null; crossHref?: string }) {
  const s = lotStats(lot, popped);
  const hints = isFeminized ? feminizedHints(s) : [];
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
      <p className="font-medium wrap-anywhere">{lot.strainName}</p>
      <p>
        {s.left} of {lot.seedCount} seeds left{lot.keptWhere ? `, in ${lot.keptWhere}` : ""}
        {lot.gotOn ? ` · ${formatCalendarDay(lot.gotOn)}` : ""}
      </p>
      <p className="text-zinc-600 dark:text-zinc-400">{isFeminized === null ? "Not known if they're feminized" : isFeminized ? "Feminized" : "Regular"}</p>
      {s.popped > 0 && (
        <p>
          {s.popped} popped, {s.cameUp} came up. {s.females} female, {s.males} male{s.maleShare !== undefined ? ` (${s.maleShare}% of the ones that are known)` : ""}, {s.notSexed} not known yet. {s.herms} hermed{s.herms > 0 ? ` (${s.hermShare}%)` : ""}.
        </p>
      )}
      {hints.map((h) => (
        <p key={h} className="text-amber-700 dark:text-amber-500">
          {h}
        </p>
      ))}
      {lot.notes && <p className="whitespace-pre-wrap wrap-anywhere">{lot.notes}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {s.left > 0 && (
          <Link href={`/batches?pop=${lot.strainId}`} className={tapLinkClass}>
            Pop seeds
          </Link>
        )}
        {crossHref && (
          <Link href={crossHref} className={tapLinkClass}>
            The cross
          </Link>
        )}
      </div>
      <EditSeeds lot={lot} />
      {s.popped === 0 && <RemoveSeeds lotId={lot.id} />}
    </div>
  );
}
