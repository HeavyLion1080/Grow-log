"use client";

import Link from "next/link";
import { createContext, useContext, useState, type ReactNode } from "react";
import { formatCalendarDay, formatDay } from "../batches/format-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { NumberField } from "../rooms/moment-fields";
import { Buttons, useSave } from "../save-form";
import { tapLinkClass } from "../tap-size";
import { saveSprayLabels } from "./program-actions";
import { daysText } from "./programs";
import { labelValues, harvestFrom, tooSoon, type Spray, type SprayLabel } from "./sprays";

type Sprayed = ReadonlyMap<string, { label: string; sprays: Spray[] }>;
const SprayedBatches = createContext<Sprayed>(new Map());

/** What was sprayed on each batch, for every harvest form under it (T288). */
export function SprayProvider({ sprayed, children }: { sprayed: Sprayed; children: ReactNode }) {
  return <SprayedBatches value={sprayed}>{children}</SprayedBatches>;
}

/** Says so when a harvest comes sooner after a spray than its label allows. It never blocks it. */
export function SprayWarning({ batchIds, day }: { batchIds: string[]; /** The form's harvest day, or today. */ day?: string }) {
  const sprayed = useContext(SprayedBatches);
  const today = useToday();
  const timeZone = deviceTimeZone();
  const found = today
    ? batchIds.flatMap((id) => tooSoon(sprayed.get(id)?.sprays ?? [], day || today, timeZone).map((s) => ({ ...s, id, batch: sprayed.get(id)!.label })))
    : [];
  return (
    // Always there, so a screen reader says it once it's filled in.
    <div role="status" className="empty:hidden">
      {found.length > 0 && (
        <div className="flex flex-col gap-1 rounded border border-amber-600 p-3 text-sm">
          <p className="font-medium">Too soon after a spray</p>
          {found.map((s) => (
            <p key={`${s.id} ${s.product}`}>
              {batchIds.length > 1 && `${s.batch}: `}
              {s.product} was sprayed on {formatDay(s.at)}. Its label says to wait {daysText(s.harvestDays!)}, until {formatCalendarDay(harvestFrom(s, timeZone)!)}.
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** Each product's last spray on a batch, with what its label says. */
export function SprayList({ sprays, isGrowing }: { sprays: Spray[]; isGrowing: boolean }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  if (!today || sprays.length === 0) return null;
  const timeZone = deviceTimeZone();
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Last sprayed</h2>
      <ul className="flex flex-col gap-2 text-sm">
        {sprays.map((s) => {
          const from = harvestFrom(s, timeZone);
          return (
            <li key={s.product}>
              <span className="font-medium wrap-anywhere">{s.product}</span> · {formatDay(s.at)}
              {s.reentryHours !== null && <p>Stay out for {s.reentryHours === 1 ? "1 hour" : `${s.reentryHours} hours`} after spraying it.</p>}
              {isGrowing && from && from > today && <p className="text-amber-700 dark:text-amber-500">Don&apos;t harvest before {formatCalendarDay(from)}.</p>}
            </li>
          );
        })}
      </ul>
      {sprays.some((s) => s.reentryHours === null && s.harvestDays === null) && (
        <Link href="/programs#labels" className={`${tapLinkClass} self-start text-sm`}>
          Fill in what the label says
        </Link>
      )}
    </section>
  );
}

/** What each product's label says, for all of them at once. */
export function SprayLabels({ labels }: { labels: SprayLabel[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const { error, pending, submit } = useSave(saveSprayLabels, () => setIsOpen(false));
  if (labels.length === 0) return null;
  return (
    <section id="labels" className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">What the labels say</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        For the products in your IPM programs. A batch&apos;s page then says when you can harvest, and the harvest forms warn if it&apos;s too soon. A spray you only typed as a note isn&apos;t counted.
      </p>
      {isOpen ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(new FormData(e.currentTarget));
          }}
          className="flex flex-col gap-4"
        >
          {labels.map((l) => (
            <fieldset key={l.name} className="flex flex-wrap gap-3">
              <legend className="mb-1 font-medium wrap-anywhere">{l.name}</legend>
              <input type="hidden" name="product" value={l.name} />
              <input type="hidden" name="opened" value={labelValues(l)} />
              <NumberField name="reentryHours" label="Stay out for (REI)" unit="hours" defaultValue={l.reentryHours ?? undefined} />
              <NumberField name="harvestDays" label="Before a harvest (PHI)" unit="days" defaultValue={l.harvestDays ?? undefined} />
            </fieldset>
          ))}
          <Buttons error={error} pending={pending} onClose={() => setIsOpen(false)} />
        </form>
      ) : (
        <>
          <ul className="flex flex-col gap-1 text-sm">
            {labels.map((l) => (
              <li key={l.name} className="wrap-anywhere">
                {l.name}:{" "}
                {[l.reentryHours !== null && `stay out for ${l.reentryHours} h`, l.harvestDays !== null && `${daysText(l.harvestDays)} before a harvest`].filter(Boolean).join(", ") || "not filled in"}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setIsOpen(true)} className="min-h-12 self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700">
            Change them
          </button>
        </>
      )}
    </section>
  );
}
