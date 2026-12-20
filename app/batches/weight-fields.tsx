"use client";

import { useSyncExternalStore } from "react";
import { WEIGHED_AS, WEIGHED_AS_LABELS, isWeighedAs, type WeighedAs } from "@/db/weighed-as";

// text-base: an iPhone zooms in on any smaller field.
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-900";

// The last choice, so every harvest starts with it. Kept on this device only.
const KEY = "weighed-as";
const listeners = new Set<() => void>();
// Also kept here, since a browser can refuse localStorage.
let picked: WeighedAs | undefined;

function lastWeighedAs(): WeighedAs {
  if (picked) return picked;
  try {
    const saved = localStorage.getItem(KEY);
    if (isWeighedAs(saved)) return saved;
  } catch {}
  return "whole_plant";
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function rememberWeighedAs(value: WeighedAs) {
  picked = value;
  try {
    localStorage.setItem(KEY, value);
  } catch {}
  for (const listener of listeners) listener();
}

/** What was weighed last time on this device. */
export function useWeighedAs(): WeighedAs {
  return useSyncExternalStore(subscribe, lastWeighedAs, () => "whole_plant" as const);
}

/** Asks what was on the scale. */
export function WeighedAsField({
  value,
  onChange,
}: {
  value: WeighedAs;
  onChange: (value: WeighedAs) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">What are you weighing?</span>
      <select
        name="weighedAs"
        value={value}
        onChange={(e) => {
          if (isWeighedAs(e.target.value)) onChange(e.target.value);
        }}
        className={`${inputClass} self-start`}
      >
        {WEIGHED_AS.map((w) => (
          <option key={w} value={w}>
            {WEIGHED_AS_LABELS[w]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The wet weight of a harvest, in grams. Not type="number", which hides what's wrong with a typo. */
export function WeightField({
  label,
  defaultValue,
  isRequired = false,
}: {
  label: string;
  defaultValue?: number;
  isRequired?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <input
        name="weight"
        inputMode="decimal"
        autoComplete="off"
        required={isRequired}
        defaultValue={defaultValue}
        className={`${inputClass} w-32`}
      />
    </label>
  );
}
