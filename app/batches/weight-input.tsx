import { DEFAULT_WEIGHED_AS, WEIGHED_AS, WEIGHED_AS_NAMES, type WeighedAs } from "@/db/weighed-as";
import { WEIGHT_LABELS, type WeightType } from "./weights";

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
  return (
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
          className={`${inputClass} w-32`}
        />
      </label>
      {type === "harvested" && <WeighedAsSelect defaultValue={defaultWeighedAs ?? undefined} />}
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
