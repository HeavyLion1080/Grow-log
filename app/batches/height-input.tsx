const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** The height box, in inches (T25). Text, so a comma works too: parseHeight in growth.ts checks it. */
export function HeightInput({ defaultValue, isOptional = false }: { defaultValue?: string; isOptional?: boolean }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">Height, in inches{isOptional && " (optional)"}</span>
      <input
        name="height"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        required={!isOptional}
        defaultValue={defaultValue}
        className={`${inputClass} w-32`}
      />
    </label>
  );
}
