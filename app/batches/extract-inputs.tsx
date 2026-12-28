import { EXTRACT_FROM } from "../../db/see-and-do";
import type { DryFields } from "./dry";
import { Grams } from "./dry-inputs";
import type { Extract } from "./extracts";

/** The boxes of a wash or press (T126). `event` is the one being fixed. Read in extracts.ts. */
export function ExtractInput({ type, event }: { type: Extract; event?: Omit<DryFields, "weightGrams"> & { weightGrams?: number | null } }) {
  return (
    <>
      <fieldset className="flex flex-col">
        <legend className="text-sm font-medium">What went in?</legend>
        {Object.entries(EXTRACT_FROM[type]).map(([value, name]) => (
          <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="madeFrom" value={value} required defaultChecked={event?.aspect === value} />
            {name}
          </label>
        ))}
      </fieldset>
      <Grams name="dryWeight" label="How much went in" required defaultValue={event?.weightGrams} />
      <Grams name="made" label={type === "washed" ? "Hash, once it's dry" : "Rosin that came out"} defaultValue={event?.outGrams} />
      {type === "washed" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Still drying? Leave the hash empty and add it later on the batch&apos;s page.</p>
      )}
    </>
  );
}
