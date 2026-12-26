"use client";

import { useState } from "react";
import { DEFAULT_WEIGHED_AS, WEIGHED_AS, WEIGHED_AS_NAMES, type WeighedAs } from "@/db/weighed-as";
import { typedOunces, WEIGHT_LABELS, type WeightType } from "./weights";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * The weight box for a harvest or dry done, in grams. Text, not a number input, so a comma works
 * as the decimal point too: parseWeight in weights.ts checks it. A harvest also asks how the plant
 * was weighed, starting on whole plant.
 */
export function WeightInput({
  type,
  isRequired = false,
  defaultValue,
  defaultWeighedAs,
}: {
  type: WeightType;
  isRequired?: boolean;
  defaultValue?: string;
  defaultWeighedAs?: WeighedAs | null;
}) {
  // Starts from the weight passed in, e.g. the one Wrong weight is fixing.
  const [typed, setTyped] = useState(defaultValue ?? "");
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">
            {WEIGHT_LABELS[type]}, in grams{isRequired ? "" : " (optional)"}
          </span>
          <input
            name="weight"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            required={isRequired}
            defaultValue={defaultValue}
            onChange={(e) => setTyped(e.target.value)}
            className={`${inputClass} w-32`}
          />
        </label>
        {type === "harvested" && <WeighedAsSelect defaultValue={defaultWeighedAs ?? undefined} />}
      </div>
      <OuncesHint typed={typed} />
    </div>
  );
}

/** How the plant went on the scale. Only saved if a weight is typed. */
export function WeighedAsSelect({
  defaultValue = DEFAULT_WEIGHED_AS,
  value,
  onChange,
}: {
  defaultValue?: WeighedAs;
  /** Set both to control it, e.g. to keep the choice from row to row. */
  value?: WeighedAs;
  onChange?: (value: WeighedAs) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">Weighed as</span>
      <select
        name="weighedAs"
        {...(value === undefined ? { defaultValue } : { value })}
        onChange={(e) => onChange?.(e.target.value as WeighedAs)}
        className={inputClass}
      >
        {WEIGHED_AS.map((w) => (
          <option key={w} value={w}>
            {WEIGHED_AS_NAMES[w]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The weight being typed, in ounces (T83). Goes under the row, not in the label, so it's not read as the box's name. */
export function OuncesHint({ typed }: { typed: string }) {
  return (
    <span aria-live="polite" className="text-sm text-zinc-600 dark:text-zinc-400">
      {typedOunces(typed)}
    </span>
  );
}
