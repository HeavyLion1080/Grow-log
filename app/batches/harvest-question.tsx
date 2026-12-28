"use client";

import { useState, type KeyboardEvent } from "react";
import { OuncesHint, WeighedAsSelect } from "./weight-input";
import { batchAndPlantCount, plantCountLabel } from "./batch-count";
import { askedBatchIds, isWetWeightDay, type HarvestQuestion } from "./harvest";
import { formatCalendarDay, formatDay } from "./format-day";
import { useToday } from "./use-today";

const severalClass =
  "rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
const primaryClass =
  "rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";

/**
 * Asks about the harvest when batches still in flower move into a drying room (T79). Move several
 * passes `batchName`, which names the batch when it's about one, and shows its weight box under the
 * list (AskedWeight), since its bar is too small for it. It also passes `isLive` while the page's own
 * question follows the ticks (T214), so a screen reader isn't interrupted by each one.
 */
export function HarvestQuestionText({
  question,
  batchName,
  isLive = false,
}: {
  question: HarvestQuestion;
  batchName?: (id: string) => string | undefined;
  isLive?: boolean;
}) {
  const { batches, plants, moving, movingPlants, day } = question;
  const ids = askedBatchIds(question);
  const name = batches === 1 ? batchName?.(ids[0]) : undefined;
  const isWetDay = isWetWeightDay(day, useToday());
  // Noon on the grower's device, so it stays that day in every time zone.
  const on = formatCalendarDay(day);
  const are = batches === 1 ? "is" : "are";
  const ofAll = `of the ${moving} (${plantCountLabel(movingPlants)})`;
  const which = name
    ? `${name} (${plantCountLabel(plants)}) is ${moving > 1 ? `the only one ${ofAll} ` : ""}still in flower`
    : moving === 1
      ? `This batch (${plantCountLabel(plants)}) is still in flower`
      : batches === moving
        ? `All ${batchAndPlantCount(batches, plants)} are still in flower`
        : `${batchAndPlantCount(batches, plants)} ${ofAll} ${are} still in flower`;
  return (
    <div role={isLive ? "status" : "alert"} className="flex flex-col gap-1 text-sm text-amber-700 dark:text-amber-500">
      <p>
        {which}, and this is a {question.isFreezer ? "freezer" : "drying room"}. Log the harvest on {on} too{question.isFreezer && ", as fresh frozen"}?
      </p>
      {name ? (
        <p className="font-medium">Its wet weight can go in the box under the list, or be added later.</p>
      ) : batches === 1 ? (
        <HarvestWeight isWetDay={isWetDay} />
      ) : (
        <p className="font-medium">
          Untick any not cut yet. The harvest is saved with no weight. Add it later under Weights on Home
          {isWetDay && ", today if you want a wet weight, since they lose water from now on"}.
        </p>
      )}
    </div>
  );
}

/** The weight box of Move several's question, under its list, when it's about one batch (T214). */
export function AskedWeight({ question, name }: { question: HarvestQuestion; name: string }) {
  const isWetDay = isWetWeightDay(question.day, useToday());
  return (
    <div className="flex flex-col gap-1 text-sm text-amber-700 dark:text-amber-500">
      <p className="font-medium">Harvest of {name}</p>
      {/* Starts over for another batch, so a weight never goes to the wrong one. Not for another day. */}
      <HarvestWeight key={askedBatchIds(question)[0]} isWetDay={isWetDay} />
    </div>
  );
}

/** Why a move into a drying room or freezer can't log the harvest: the flower date is a later guess (T198). */
export function GuessedFlowerNote({ startedAt }: { startedAt: Date }) {
  return (
    <p role="status" className="text-sm text-amber-700 dark:text-amber-500">
      The harvest can&apos;t be logged with this move: the flower date, {formatDay(startedAt)}, is
      later, but it&apos;s only a guess. If the batch was in flower by then, fix that date first with
      &quot;Fix a mistake&quot;.
    </p>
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
        <WeighedAsSelect name="harvestWeighedAs" />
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

/**
 * "Move several" or "Harvest several" at the top of one batch's form (T187). A typed wet weight
 * isn't taken along, so it asks first if there is one.
 */
export function SeveralButton({
  label,
  weightName,
  disabled,
  onGo,
}: {
  label: string;
  /** The form's wet weight box. */
  weightName: string;
  /** While the form itself is saving, or the batch would be saved and ticked in the other one too. */
  disabled: boolean;
  onGo: (form: FormData) => void;
}) {
  const [isAsking, setIsAsking] = useState(false);
  if (isAsking) {
    return (
      <div role="alert" className="flex flex-col gap-2 text-sm text-amber-700 dark:text-amber-500">
        <p>The weight you typed isn&apos;t kept. Weigh each batch on the Weights page.</p>
        <div className="flex gap-2">
          <button type="button" disabled={disabled} onClick={(e) => onGo(new FormData(e.currentTarget.form!))} className={severalClass}>
            Continue
          </button>
          <button type="button" onClick={() => setIsAsking(false)} className={severalClass}>
            Stay
          </button>
        </div>
      </div>
    );
  }
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        const form = new FormData(e.currentTarget.form!);
        if (String(form.get(weightName) ?? "").trim()) setIsAsking(true);
        else onGo(form);
      }}
      className={`self-start ${severalClass}`}
    >
      {label}
    </button>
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
