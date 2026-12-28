"use client";

import { useState } from "react";
import { WEIGHED_AS, WEIGHED_AS_NAMES, type WeighedAs } from "@/db/weighed-as";
import { useDefaultWeighedAs } from "./weighed-as-default";
import { typedOunces, WEIGHT_LABELS, type WeightType } from "./weights";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * The weight box for a harvest or dry done, in grams. Text, not a number input, so a comma works
 * as the decimal point too: parseWeight in weights.ts checks it. A harvest also asks how the plant
 * was weighed, starting on how the grower usually does it (T80).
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
        {type !== "dry_done" && <WeighedAsSelect defaultValue={defaultWeighedAs ?? undefined} />}
      </div>
      <OuncesHint typed={typed} />
    </div>
  );
}

/** What the harvest is for (T127). Sent as "harvestFor". */
export function HarvestFor({ value, onChange }: { value?: boolean; onChange?: (isFrozen: boolean) => void }) {
  return (
    <fieldset className="flex flex-col">
      <legend className="text-sm font-medium">What is it for?</legend>
      {([false, true] as const).map((isFrozen) => (
        <label key={String(isFrozen)} className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="radio"
            name="harvestFor"
            value={isFrozen ? "frozen" : "dry"}
            {...(value === undefined ? { defaultChecked: !isFrozen } : { checked: value === isFrozen, onChange: () => onChange?.(isFrozen) })}
          />
          {isFrozen ? "Hash, frozen fresh" : "Flower, or to dry first"}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * How the plant went on the scale. Only saved if a weight is typed. Starts on `defaultValue`, or on
 * the grower's own default. Next can show a page again as it was left, so if the default was changed
 * in Settings meanwhile, it follows, unless the grower picked something here.
 */
export function WeighedAsSelect({
  name = "weighedAs",
  defaultValue,
  value,
  onChange,
}: {
  name?: string;
  defaultValue?: WeighedAs;
  /** Set both to control it, e.g. to keep the choice from row to row. */
  value?: WeighedAs;
  onChange?: (value: WeighedAs) => void;
}) {
  const usual = useDefaultWeighedAs();
  const [start, setStart] = useState(defaultValue ?? usual);
  const [isPicked, setIsPicked] = useState(false);
  if (!isPicked && start !== (defaultValue ?? usual)) setStart(defaultValue ?? usual);
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">Weighed as</span>
      <select
        name={name}
        // Drawn anew for another default, so it's marked as the default and doesn't count as typed.
        key={value === undefined ? start : "controlled"}
        {...(value === undefined ? { defaultValue: start } : { value })}
        onChange={(e) => {
          setIsPicked(true);
          onChange?.(e.target.value as WeighedAs);
        }}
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
