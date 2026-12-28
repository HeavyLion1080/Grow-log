"use client";

import { useState } from "react";
import { JUDGED_BY, MAX_DETAIL, type JudgedBy } from "@/db/see-and-do";
import type { DryFields, DryWeight } from "./dry";
import { OuncesHint } from "./weight-input";

// The boxes for weights after the harvest (T88, T81) and how dry was judged (T89), in the log form
// and in "Fix a mistake". What they send is read in dry.ts.

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** A weight typed in grams. Text, not a number input, so a comma works as the decimal point too. */
export function Grams({ name, label, defaultValue, required }: {
  name: string;
  label: string;
  defaultValue?: number | null;
  required?: boolean;
}) {
  const start = defaultValue == null ? "" : String(defaultValue);
  const [typed, setTyped] = useState(start);
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">
          {label}, in grams{!required && " (optional)"}
        </span>
        <input
          name={name}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          required={required}
          defaultValue={start}
          onChange={(e) => setTyped(e.target.value)}
          className={`${inputClass} w-32`}
        />
      </label>
      <OuncesHint typed={typed} />
    </div>
  );
}

type Event = { weightGrams?: number | null } & Omit<DryFields, "weightGrams">;

/** `event` is the one being fixed. */
export function DryWeightInput({ type, event }: { type: DryWeight; event?: Event }) {
  const hintClass = "text-sm text-zinc-600 dark:text-zinc-400";
  if (type === "sample_weight") {
    return (
      <>
        <p className={hintClass}>
          Weigh the same branch or bud each time. The batch&apos;s page shows how much of its weight is gone.
        </p>
        <Grams name="dryWeight" label="Weight of the sample" required defaultValue={event?.weightGrams} />
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Which one? (optional)</span>
          <input
            name="sample"
            maxLength={MAX_DETAIL}
            placeholder="Branch 1"
            defaultValue={event?.detail ?? undefined}
            className={inputClass}
          />
          <span className={hintClass}>Only if you follow more than one. Use the same name each time.</span>
        </label>
      </>
    );
  }
  if (type === "cured") {
    return (
      <>
        <p className={hintClass}>The whole batch&apos;s flower. The dry and trimmed weights stay as they are.</p>
        <Grams name="dryWeight" label="Weight after the cure" required defaultValue={event?.weightGrams} />
      </>
    );
  }
  return (
    <>
      <p className={hintClass}>What you trimmed now, weighed dry. Trimming over several days gets added up. If you trim wet, that
        weight goes on the harvest.</p>
      <Grams name="dryWeight" label="Trimmed flower" required defaultValue={event?.weightGrams} />
      <Grams name="trim" label="Trim" defaultValue={event?.trimGrams} />
      <Grams name="larf" label="Larf or smalls" defaultValue={event?.larfGrams} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="moreToTrim" defaultChecked={event?.aspect === "more"} />
        There&apos;s more to trim later
      </label>
    </>
  );
}

/** How a dry done was judged, with the number for a meter. */
export function JudgedInput({ event }: { event?: Event }) {
  const start = (event?.aspect ?? "") as JudgedBy | "";
  const [by, setBy] = useState(start);
  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">How did you judge it? (optional)</span>
        <select
          name="judgedBy"
          defaultValue={start}
          onChange={(e) => setBy(e.target.value as typeof by)}
          className={`${inputClass} self-start`}
        >
          <option value="">Not saved</option>
          {Object.entries(JUDGED_BY).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {(by === "water_activity" || by === "moisture_meter") && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">
            {by === "water_activity" ? "Water activity, from 0 to 1" : "Moisture, in percent"} (optional)
          </span>
          <input
            // Another meter has another number.
            key={by}
            name="meterReading"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder={by === "water_activity" ? "0.58" : "11.5"}
            defaultValue={by === start ? (event?.meterReading ?? undefined) : undefined}
            className={`${inputClass} w-32`}
          />
        </label>
      )}
    </>
  );
}
