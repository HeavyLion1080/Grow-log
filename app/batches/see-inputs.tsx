"use client";

import { useState } from "react";
import {
  ASPECT_NAMES,
  MAX_DETAIL,
  PROBLEM_ASPECTS,
  PROBLEM_CHOICES,
  TRAINING_CHOICES,
  type ProblemAspect,
  type RatingAspect,
} from "@/db/see-and-do";
import { isDryWeight, type DryFields } from "./dry";
import { DryWeightInput, JudgedInput } from "./dry-inputs";
import { SOMETHING_ELSE } from "./follow-ups";

// The boxes for ratings, problems, trainings and responses (T116, T26, T27), in the log form and in
// "Fix a mistake". What they send is read in follow-ups.ts.

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

const HINTS: Partial<Record<RatingAspect, string>> = {
  vigor: "10 grows the strongest",
  leafiness: "10 is the leafiest",
  frost: "10 is the frostiest",
  terps: "10 smells the strongest",
};

function Scores({ name, label, hint, defaultValue, empty, required, noneLabel }: {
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

/** How a batch rates on one thing. Terps also have what they smell like. */
export function RatingInput({ aspect, isFix, score, smell }: {
  aspect: RatingAspect;
  /** Changing a saved one, so it can't be empty. */
  isFix?: boolean;
  score?: number | null;
  smell?: string | null;
}) {
  if (aspect === "amber") {
    return (
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{ASPECT_NAMES.amber}, in percent</span>
        <input
          name="amber"
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          step={1}
          required={isFix}
          defaultValue={score ?? undefined}
          className={`${inputClass} w-28`}
        />
      </label>
    );
  }
  return (
    <>
      <Scores
        name={aspect}
        label={ASPECT_NAMES[aspect]}
        hint={HINTS[aspect]}
        empty={isFix ? "Pick 1 to 10" : "Not rated"}
        required={isFix}
        defaultValue={score ? String(score) : undefined}
      />
      {aspect === "terps" && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">What it smells like (optional)</span>
          <input name="smell" maxLength={MAX_DETAIL} placeholder="Gas, citrus" defaultValue={smell ?? undefined} className={inputClass} />
        </label>
      )}
    </>
  );
}

/** A list to pick from, with a text box for anything that isn't on it. */
export function DetailPick({ label, choices, defaultValue, empty, required = true }: {
  label: string;
  choices: readonly string[];
  defaultValue?: string | null;
  empty: string;
  required?: boolean;
}) {
  const start = !defaultValue ? "" : choices.includes(defaultValue) ? defaultValue : SOMETHING_ELSE;
  const [picked, setPicked] = useState(start);
  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{label}</span>
        <select name="detail" required={required} defaultValue={start} onChange={(e) => setPicked(e.target.value)} className={`${inputClass} self-start`}>
          <option value="">{empty}</option>
          {choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value={SOMETHING_ELSE}>Something else</option>
        </select>
      </label>
      {picked === SOMETHING_ELSE && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">What is it?</span>
          <input
            name="detailText"
            required
            maxLength={MAX_DETAIL}
            defaultValue={start === SOMETHING_ELSE ? defaultValue! : undefined}
            className={inputClass}
          />
        </label>
      )}
    </>
  );
}

export function TrainingPick(props: { label?: string; defaultValue?: string | null; empty?: string; required?: boolean }) {
  return <DetailPick label="What was done?" empty="Pick a training" choices={TRAINING_CHOICES} {...props} />;
}

const problemPick = (aspect: ProblemAspect, defaultValue?: string | null) => (
  <DetailPick
    // Another kind has another list.
    key={aspect}
    label={aspect === "deficiency" || aspect === "toxicity" ? "Which nutrient?" : `Which ${aspect}?`}
    empty="Pick one"
    choices={PROBLEM_CHOICES[aspect]}
    defaultValue={defaultValue}
  />
);

/** What kind of problem, then which one. */
export function ProblemInput() {
  const [aspect, setAspect] = useState<ProblemAspect>();
  return (
    <>
      <fieldset className="flex flex-wrap gap-x-6">
        <legend className="text-sm font-medium">What kind?</legend>
        {PROBLEM_ASPECTS.map((a) => (
          <label key={a} className="flex min-h-11 items-center gap-2">
            <input type="radio" name="aspect" value={a} required checked={aspect === a} onChange={() => setAspect(a)} />
            {ASPECT_NAMES[a]}
          </label>
        ))}
      </fieldset>
      {aspect && problemPick(aspect)}
    </>
  );
}

/** How the plants responded to a training, 1 to 10. */
export function ResponseInput({ defaultValue }: { defaultValue?: string }) {
  return (
    <Scores
      name="response"
      label="How did they respond?"
      hint="10 is the best"
      empty="Pick 1 to 10"
      noneLabel="No response needed"
      required
      defaultValue={defaultValue}
    />
  );
}

/** What "Wrong choice or number" shows for the event that's picked. */
export function DetailsInput({ event }: {
  event: { type: string; score?: number | null; weightGrams?: number | null } & Omit<DryFields, "weightGrams">;
}) {
  const { type, aspect, detail, score } = event;
  if (type === "rating") return <RatingInput aspect={aspect as RatingAspect} isFix score={score} smell={detail} />;
  if (type === "problem") return problemPick(aspect as ProblemAspect, detail);
  if (type === "dry_done") return <JudgedInput event={event} />;
  if (isDryWeight(type)) return <DryWeightInput type={type} event={event} />;
  if (type === "follow_up") return <ResponseInput defaultValue={score ? String(score) : "none"} />;
  return <TrainingPick defaultValue={detail} />;
}
