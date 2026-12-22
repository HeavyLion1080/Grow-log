"use client";

import type { KeyboardEvent } from "react";
import { batchAndPlantCount, plantCountLabel } from "./batch-count";
import type { HarvestQuestion } from "./harvest";
import { formatDay } from "./moved-start-note";

const primaryClass =
  "rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";

/** Asks about the harvest when batches still in flower move into a drying room (T79). */
export function HarvestQuestionText({ question }: { question: HarvestQuestion }) {
  const { batches, plants, moving, day } = question;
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
      <p className="font-medium">
        The harvest is saved with no weight. Add it later on the weighing screen, today if you
        want a wet weight, since {batches === 1 ? "it loses" : "they lose"} water from now on.
      </p>
    </div>
  );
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
