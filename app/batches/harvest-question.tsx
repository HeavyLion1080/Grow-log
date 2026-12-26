"use client";

import { useState, type KeyboardEvent } from "react";
import { OuncesHint } from "./weight-input";
import { DEFAULT_WEIGHED_AS, WEIGHED_AS, WEIGHED_AS_NAMES } from "@/db/weighed-as";
import { batchAndPlantCount, plantCountLabel } from "./batch-count";
import { isWetWeightDay, type HarvestQuestion } from "./harvest";
import { formatDay } from "./moved-start-note";
import { useToday } from "./use-today";

const primaryClass =
  "rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";

/** Asks about the harvest when batches still in flower move into a drying room (T79). */
export function HarvestQuestionText({ question }: { question: HarvestQuestion }) {
  const { batches, plants, moving, day } = question;
  const isWetDay = isWetWeightDay(day, useToday());
  // Noon on the grower's device, so it stays that day in every time zone.
  const on = formatDay(new Date(`${day}T12:00:00`));
  const are = batches === 1 ? "is" : "are";
  const which =
    moving === 1
      ? `This batch (${plantCountLabel(plants)}) is still in flower`
      : batches === moving
        ? `All ${batchAndPlantCount(batches, plants)} are still in flower`
        : `${batchAndPlantCount(batches, plants)} of the ${moving} ${are} still in flower`;
  return (
    <div role="alert" className="flex flex-col gap-1 text-sm text-amber-700 dark:text-amber-500">
      <p>
        {which}, and this is a drying room. Log the harvest on {on} too?
      </p>
      {batches === 1 ? (
        <HarvestWeight isWetDay={isWetDay} />
      ) : (
        <p className="font-medium">
          The harvest is saved with no weight. Add it later under Weights on Home
          {isWetDay && ", today if you want a wet weight, since they lose water from now on"}.
        </p>
      )}
    </div>
  );
}

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";

/**
 * The wet weight, optional, when the question is about one batch. Typing in it doesn't take the
 * question away (`isHarvestWeightChange`).
 */
function HarvestWeight({ isWetDay }: { isWetDay: boolean }) {
  const [typed, setTyped] = useState("");
  return (
    <div data-harvest-weight className="flex flex-col gap-2">
      <p className="font-medium">
        Type the wet weight now, or leave it blank and add it later under Weights on Home.
        {isWetDay && " Today is best for a wet weight, since it loses water from now on."}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span>Wet weight (g, optional)</span>
          <input
            name="harvestWeight"
            inputMode="decimal"
            autoComplete="off"
            placeholder="452.5"
            onChange={(e) => setTyped(e.target.value)}
            className={`${inputClass} w-32`}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Weighed as</span>
          <select name="harvestWeighedAs" defaultValue={DEFAULT_WEIGHED_AS} className={inputClass}>
            {WEIGHED_AS.map((w) => (
              <option key={w} value={w}>
                {WEIGHED_AS_NAMES[w]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {/* Under the row, so the boxes and buttons beside it stay in line. */}
      <OuncesHint typed={typed} />
    </div>
  );
}

/** A change in the weight box under the question, which shouldn't take the question away. */
export function isHarvestWeightChange(e: { target: EventTarget | null }): boolean {
  return e.target instanceof Element && e.target.closest("[data-harvest-weight]") !== null;
}

/** The answers, in place of the form's save button. The one that's clicked is sent with the form. */
export function HarvestAnswers({ isMany, disabled }: { isMany: boolean; disabled: boolean }) {
  return (
    <>
      <button
        type="submit"
        name="harvestToo"
        value="yes"
        disabled={disabled}
        className={primaryClass}
      >
        Harvest and move
      </button>
      <button
        type="submit"
        name="harvestToo"
        value="no"
        disabled={disabled}
        className="rounded border border-zinc-300 px-4 py-2 disabled:opacity-50 dark:border-zinc-700"
      >
        {isMany ? "Only move them" : "Only move it"}
      </button>
    </>
  );
}

/**
 * Enter in a field presses a form's first save button, which would be "Harvest and move". So while the
 * question shows, only a tap on an answer (or Enter on it) counts.
 */
export function keepEnterFromAnswering(
  e: KeyboardEvent<HTMLFormElement>,
  question: HarvestQuestion | undefined,
) {
  if (question && e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
}

/** Adds the clicked answer to the form that's sent. */
export function addHarvestAnswer(
  formData: FormData,
  submitter: HTMLElement | null,
  question: HarvestQuestion | undefined,
) {
  if (!question || !(submitter instanceof HTMLButtonElement)) return;
  formData.set("harvestToo", submitter.value);
  formData.set("harvestKey", question.key);
}
