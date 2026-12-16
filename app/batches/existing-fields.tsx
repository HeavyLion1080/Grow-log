import { useState } from "react";
import { ORIGIN_LABELS, ORIGINS, type Origin } from "@/db/origins";
import {
  MAX_DAYS_AGO,
  originOfStage,
  type CurrentStage,
  type StepDate,
} from "./existing-steps";
import { useToday } from "./use-today";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** Asks for one step's date: the day, about how many days ago, or unknown if that's allowed. */
export function StepDateField({
  field,
  label,
  unknownLabel,
  startsAs = "date",
}: {
  /** Names the inputs, for readStepDate. */
  field: string;
  label: string;
  /** What to call not having a date. Left out if a date is needed. */
  unknownLabel?: string;
  /** The choice that's picked at first. */
  startsAs?: StepDate["kind"];
}) {
  const [picked, setPicked] = useState<StepDate["kind"]>(startsAs);
  const today = useToday();
  // A date can become needed when the stage changes.
  const kind = picked === "unknown" && !unknownLabel ? "date" : picked;

  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <select
          name={`${field}Kind`}
          aria-label={`${label}: how well you know it`}
          value={kind}
          onChange={(e) => setPicked(e.target.value as StepDate["kind"])}
          className={inputClass}
        >
          <option value="date">On this date</option>
          <option value="ago">About this many days ago</option>
          {unknownLabel && <option value="unknown">{unknownLabel}</option>}
        </select>
        {kind === "date" && (
          <input
            name={`${field}Date`}
            type="date"
            aria-label={label}
            required
            max={today || undefined}
            className={inputClass}
          />
        )}
        {kind === "ago" && (
          <input
            name={`${field}Ago`}
            type="number"
            aria-label={`${label}, days ago`}
            min={0}
            max={MAX_DAYS_AGO}
            step={1}
            required
            placeholder="20"
            className={`${inputClass} w-24`}
          />
        )}
      </div>
    </fieldset>
  );
}

/**
 * The questions about plants that are already growing: the stage they're in now, and when they
 * got to each step. Goes inside a form; readStepDates reads the answers.
 */
export function ExistingFields({
  stages,
  origin: fixedOrigin,
  isAutoflower,
}: {
  stages: readonly CurrentStage[];
  /** How the plants started, if the form already knows. */
  origin?: Origin;
  /** The picked strain starts flowering by itself, so there is no flip to ask about. */
  isAutoflower: boolean;
}) {
  const [stage, setStage] = useState<CurrentStage>();
  const [pickedOrigin, setPickedOrigin] = useState<Origin>();
  const knownOrigin = fixedOrigin ?? (stage && originOfStage(stage));
  const origin = knownOrigin ?? pickedOrigin;
  const isPastStart = stage === "Veg" || stage === "Flower";

  return (
    <>
      <input type="hidden" name="isExisting" value="on" />
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Stage now</legend>
        <div className="flex flex-wrap gap-4">
          {stages.map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="stage"
                value={s}
                required
                checked={stage === s}
                onChange={() => setStage(s)}
              />
              {s}
            </label>
          ))}
        </div>
      </fieldset>

      {stage && knownOrigin && <input type="hidden" name="origin" value={knownOrigin} />}
      {stage && !knownOrigin && (
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Started from</legend>
          <div className="flex gap-4">
            {ORIGINS.map((o) => (
              <label key={o} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="origin"
                  value={o}
                  required
                  checked={origin === o}
                  onChange={() => setPickedOrigin(o)}
                />
                {ORIGIN_LABELS[o]}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {stage && origin && (
        <>
          <StepDateField
            field="start"
            label={origin === "seed" ? "Date sown" : "Date cloned"}
            unknownLabel={isPastStart ? "Don't know" : undefined}
          />
          {origin === "clone" && (
            <StepDateField
              field="rooted"
              label="Date rooted"
              unknownLabel={isPastStart ? "Don't know" : "Not rooted yet, or don't know"}
              startsAs="unknown"
            />
          )}
          {isPastStart && (
            <StepDateField
              field="to_veg"
              label="Date it went to veg"
              unknownLabel={stage === "Flower" ? "Don't know" : undefined}
            />
          )}
          {stage === "Flower" && (
            <StepDateField
              // Starts over if the strain changes to the other kind, since it's another date.
              key={isAutoflower ? "flowering" : "flip"}
              field="flower"
              label={
                isAutoflower
                  ? "Date it started flowering (most plants showing first pistils)"
                  : "Flip date"
              }
            />
          )}
          <StepDateField
            field="zone"
            label="In this zone since"
            unknownLabel="Don't know"
            startsAs="unknown"
          />
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Guessed dates are tagged as estimated. A rooted or veg date you don&apos;t know is left
            out, and you can log it later. If you don&apos;t know how long it&apos;s been in this
            zone, the move is saved on the day its stage started.
          </p>
        </>
      )}
    </>
  );
}
