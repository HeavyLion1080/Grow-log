"use client";

import { useState } from "react";
import type { NotedEvent } from "../batches/day-counter";
import { formatCalendarDay, formatDay } from "../batches/format-day";
import { TestDatabaseNote } from "../batches/test-database";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { inputClass } from "../rooms/table-fields";
import { Buttons, useSave } from "../save-form";
import { savePhenoDetails } from "./actions";
import { detailsKey, MAX_SOURCE, MAX_TAG, type PhenoDetails, sexAge } from "./pheno-details";

type Props = {
  phenoId: string;
  sex: "male" | "female" | null;
  details: PhenoDetails;
  histories: NotedEvent[][];
  /** Its strain's seeds that are in the app (T120). */
  lots: { id: string; name: string }[];
  /** The day of the seed pop that made it. */
  poppedAt?: Date;
};

/** Its pack or hunt (T161), who a cut came from (T223), and when its sex showed (T226), with a form to change them. */
export function PhenoDetailsBlock(props: Props) {
  const { details, sex, histories, poppedAt } = props;
  const [isOpen, setIsOpen] = useState(false);
  const today = useToday();
  if (!today) return null;
  const age = details.sexSeenOn && sexAge(details.sexSeenOn, histories, deviceTimeZone());
  const lines = [
    details.tag && `From ${details.tag}`,
    poppedAt && `Seeds popped on ${formatDay(poppedAt)}`,
    (details.source || details.sourceOn) &&
      [details.source ? `Cut from ${details.source}` : "Cut", details.sourceOn && `arrived ${formatCalendarDay(details.sourceOn)}`].filter(Boolean).join(", "),
    sex && details.sexSeenOn && `${sex === "male" ? "Male" : "Female"} since ${formatCalendarDay(details.sexSeenOn)}${age ? `: ${age}` : ""}`,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-2 text-sm">
      {lines.map((line) => (
        <p key={line as string} className="wrap-anywhere">
          {line}
        </p>
      ))}
      {isOpen ? (
        <DetailsForm {...props} today={today} onClose={() => setIsOpen(false)} />
      ) : (
        <button type="button" onClick={() => setIsOpen(true)} className="min-h-12 self-start rounded border border-zinc-300 px-3 py-1 dark:border-zinc-700">
          {lines.length > 0 ? "Change where it came from" : "Add where it came from"}
        </button>
      )}
    </div>
  );
}

function DetailsForm({ phenoId, sex, details, lots, today, onClose }: Props & { today: string; onClose: () => void }) {
  // As it was when the form opened, so a change on another device since isn't overwritten.
  const [opened] = useState(details);
  const { error, pending, submit } = useSave(savePhenoDetails, onClose);
  const day = (name: "sourceOn" | "sexSeenOn", label: string) => (
    <label className="flex flex-col gap-1">
      <span className="font-medium">{label}</span>
      <input name={name} type="date" max={today} defaultValue={opened[name] ?? ""} className={`${inputClass} self-start`} />
    </label>
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("phenoId", phenoId);
        data.set("opened", detailsKey(opened));
        submit(data);
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="font-medium">Pack or hunt (optional)</span>
        <input name="tag" maxLength={MAX_TAG} autoComplete="off" placeholder="Pack 2" defaultValue={opened.tag ?? ""} className={inputClass} />
      </label>
      {lots.length > 0 && (
        <label className="flex flex-col gap-1">
          <span className="font-medium">Which seeds is it from? (optional)</span>
          <select name="seedLotId" defaultValue={opened.seedLotId ?? ""} className={inputClass}>
            <option value="">Not one of these</option>
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1">
        <span className="font-medium">If it&apos;s a cut, who or where is it from? (optional)</span>
        <input name="source" maxLength={MAX_SOURCE} autoComplete="off" defaultValue={opened.source ?? ""} className={inputClass} />
      </label>
      {day("sourceOn", "Day it arrived (optional)")}
      {sex && day("sexSeenOn", `Day it showed it's ${sex} (optional)`)}
      <TestDatabaseNote />
      <Buttons error={error} pending={pending} onClose={onClose} />
    </form>
  );
}
