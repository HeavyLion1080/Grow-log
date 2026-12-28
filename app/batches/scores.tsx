import { useId } from "react";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** A 1 to 10 to pick, or nothing. */
export function Scores({ name, label, hint, words, defaultValue, empty, required, noneLabel }: {
  name: string;
  label: string;
  hint?: string;
  /** What a 1, a 5 and a 10 is, on a line of its own. */
  words?: { how?: string; 1: string; 5: string; 10: string };
  defaultValue?: string;
  empty: string;
  required?: boolean;
  noneLabel?: string;
}) {
  const id = useId();
  const picker = (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">
        {label}
        {hint && <span className="font-normal text-zinc-500"> ({hint})</span>}
      </span>
      <select aria-describedby={words && id} name={name} required={required} defaultValue={defaultValue ?? ""} className={`${inputClass} self-start`}>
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
  if (!words) return picker;
  return (
    <div className="flex flex-col gap-1">
      {picker}
      {/* Outside the label, or a screen reader says it twice. */}
      <p id={id} className="text-sm text-zinc-600 dark:text-zinc-400">
        {words.how && `${words.how}. `}1 {words[1]}, 5 {words[5]}, 10 {words[10]}.
      </p>
    </div>
  );
}
