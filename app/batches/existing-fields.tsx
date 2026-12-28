import { useState } from "react";
import type { EventType } from "@/db/event-types";
import { ORIGIN_LABELS, ORIGINS, type Origin } from "@/db/origins";
import { stageAfter } from "./batch-status";
import {
  MAX_DAYS_AGO,
  MAX_WEEKS_AGO,
  originOfStage,
  readNumber,
  type CurrentStage,
  type StepDate,
} from "./existing-steps";
import { flowerStep } from "./flower-event";
import { guessPreview } from "./guess-preview";
import { deviceTimeZone, useToday } from "./use-today";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * Asks for one step's date: the day, about how many days or weeks ago, or unknown if that's allowed.
 * Shows what a guess comes out to.
 */
export function StepDateField({
  field,
  label,
  unknownLabel,
  startsAs = "date",
  startsStage,
}: {
  /** Names the inputs, for readStepDate. */
  field: string;
  label: string;
  /** What to call not having a date. Left out if a date is needed. */
  unknownLabel?: string;
  /** The choice that's picked at first. */
  startsAs?: StepDate["kind"];
  /** The event this date is for, if it starts the batch's current stage on that day. */
  startsStage?: (day: string) => EventType | undefined;
}) {
  const [picked, setPicked] = useState<StepDate["kind"]>(startsAs);
  const [amount, setAmount] = useState("");
  const today = useToday();
  // A date can become needed when the stage changes.
  const kind = picked === "unknown" && !unknownLabel ? "date" : picked;
  const typed = readNumber(amount);
  const guess: StepDate | undefined =
    kind === "ago"
      ? { kind, days: typed }
      : kind === "weeks"
        ? { kind, weeks: typed }
        : undefined;
  const preview =
    guess && guessPreview(guess, { today, timeZone: deviceTimeZone() }, startsStage);
  const startedStage = startsStage?.(today);
  const isFlower = startedStage && stageAfter(startedStage) === "Flower";

  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <select
          name={`${field}Kind`}
          aria-label={`${label}: how well you know it`}
          value={kind}
          onChange={(e) => {
            setPicked(e.target.value as StepDate["kind"]);
            // So 20 days can't turn into 20 weeks.
            setAmount("");
          }}
          className={inputClass}
        >
          <option value="date">On this date</option>
          <option value="ago">About this many days ago</option>
          <option value="weeks">About this many weeks ago</option>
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
        {guess && (
          <input
            name={kind === "weeks" ? `${field}Weeks` : `${field}Ago`}
            type="number"
            aria-label={`${label}, ${kind === "weeks" ? "weeks" : "days"} ago`}
            min={0}
            max={kind === "weeks" ? MAX_WEEKS_AGO : MAX_DAYS_AGO}
            step={1}
            required
            placeholder={kind === "weeks" ? "3" : "20"}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${inputClass} w-24`}
          />
        )}
      </div>
      {kind === "weeks" && isFlower && (
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          In week 4 now? That&apos;s about 3 weeks ago.
        </p>
      )}
      {preview && <p className="mt-1 text-sm">{preview}</p>}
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
  onStageChange,
  onOriginChange,
}: {
  stages: readonly CurrentStage[];
  /** How the plants started, if the form already knows. */
  origin?: Origin;
  /** The picked strain starts flowering by itself, so there is no flip to ask about. */
  isAutoflower: boolean;
  /** Told the stage that's picked, if the form needs it. */
  onStageChange?: (stage: CurrentStage) => void;
  /** Told what it started from, once that's picked for a stage that doesn't say it. */
  onOriginChange?: (origin: Origin) => void;
}) {
  const [stage, setStage] = useState<CurrentStage>();
  const [pickedOrigin, setPickedOrigin] = useState<Origin>();
  const knownOrigin = fixedOrigin ?? (stage && originOfStage(stage));
  const origin = knownOrigin ?? pickedOrigin;
  const isPastVeg = stage === "Flower" || stage === "Drying";
  const isPastStart = stage === "Veg" || isPastVeg;

  return (
    <>
      <input type="hidden" name="isExisting" value="on" />
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Stage now</legend>
        <div className="flex flex-wrap gap-4">
          {stages.map((s) => (
            <label key={s} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="radio"
                name="stage"
                value={s}
                required
                checked={stage === s}
                onChange={() => {
                  setStage(s);
                  onStageChange?.(s);
                }}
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
              <label key={o} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="origin"
                  value={o}
                  required
                  checked={origin === o}
                  onChange={() => {
                    setPickedOrigin(o);
                    onOriginChange?.(o);
                  }}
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
            startsStage={isPastStart ? undefined : () => (origin === "seed" ? "sown" : "cloned")}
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
              unknownLabel={isPastVeg ? "Don't know" : undefined}
              startsStage={stage === "Veg" ? () => "to_veg" : undefined}
            />
          )}
          {isPastVeg && (
            <>
              {/* Which date this asks for, in case the strain changes before it's saved. */}
              <input type="hidden" name="flowerStep" value={flowerStep(isAutoflower)} />
              <StepDateField
                // Starts over if the strain changes to the other kind, since it's another date.
                key={flowerStep(isAutoflower)}
                field="flower"
                unknownLabel={stage === "Drying" ? "Don't know" : undefined}
                startsStage={stage === "Flower" ? () => flowerStep(isAutoflower) : undefined}
                label={
                  isAutoflower
                    ? "Date it started flowering (most plants showing first pistils)"
                    : "Flip date"
                }
              />
            </>
          )}
          {stage === "Drying" && <StepDateField field="harvest" label="Date harvested" startsStage={() => "harvested"} />}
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
