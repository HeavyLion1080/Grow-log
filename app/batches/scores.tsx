const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** A 1 to 10 to pick, or nothing. */
export function Scores({ name, label, hint, defaultValue, empty, required, noneLabel }: {
  name: string;
  label: string;
  hint?: string;
  defaultValue?: string;
  empty: string;
  required?: boolean;
  noneLabel?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">
        {label}
        {hint && <span className="font-normal text-zinc-500"> ({hint})</span>}
      </span>
      <select name={name} required={required} defaultValue={defaultValue ?? ""} className={`${inputClass} self-start`}>
        <option value="">{empty}</option>
        {Array.from({ length: 10 }, (_, i) => (
          <option key={i} value={i + 1}>
            {i + 1}
          </option>
        ))}
        {noneLabel && <option value="none">{noneLabel}</option>}
      </select>
    </label>
  );
}
