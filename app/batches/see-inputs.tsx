"use client";

import { isExtract } from "./extracts";
import { ExtractInput } from "./extract-inputs";
import { useId, useState } from "react";
import {
  ASPECT_NAMES,
  MAX_DETAIL,
  PROBLEM_ASPECTS,
  PROBLEM_CHOICES,
  type SCORE_WORDS,
  TRAINING_CHOICES,
  type PlantPart,
  type ProblemAspect,
  PLANT_PARTS,
  SEVERITY,
  type RatingAspect,
} from "@/db/see-and-do";
import { isDryWeight, type DryFields } from "./dry";
import { JarFixInput } from "./jar-inputs";
import type { JarFields } from "./jars";
import { DryWeightInput, JudgedInput } from "./dry-inputs";
import { useScoreWords } from "./score-words";
import { Scores } from "./scores";
import { SOMETHING_ELSE } from "./follow-ups";
import type { SmokeFields } from "./smoke";
import { SmokeInput } from "./smoke-inputs";

// The boxes for ratings, problems, trainings and responses (T116, T26, T27), in the log form and in
// "Fix a mistake". What they send is read in follow-ups.ts.

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

const TRICHOMES = [
  ["clear", "Clear"],
  ["cloudy", "Cloudy (milky)"],
  ["amber", "Amber"],
] as const;

type Trichomes = Record<(typeof TRICHOMES)[number][0], string>;

/** Clear, cloudy and amber in percent, which add up to 100 (T306). An older one can stay at amber alone. */
function TrichomesInput({ amber, cloudy, isFix }: { amber?: number | null; cloudy?: number | null; isFix?: boolean }) {
  const isFull = typeof amber === "number" && typeof cloudy === "number";
  const [typed, setTyped] = useState({
    clear: isFull ? String(100 - amber - cloudy) : "",
    cloudy: isFull ? String(cloudy) : "",
    amber: typeof amber === "number" ? String(amber) : "",
  });
  return <TrichomeBoxes typed={typed} onType={(name, text) => setTyped({ ...typed, [name]: text })} canBeAmberAlone={isFix && !isFull} />;
}

export function TrichomeBoxes({ typed, onType, canBeAmberAlone }: {
  typed: Trichomes;
  onType: (name: keyof Trichomes, text: string) => void;
  canBeAmberAlone?: boolean;
}) {
  const filled = Object.values(typed).filter((t) => t.trim() !== "");
  const total = filled.reduce((sum, t) => sum + Number(t), 0);
  // The third is what's left, once two are filled in.
  const empty = TRICHOMES.filter(([name]) => typed[name].trim() === "");
  const isWhole = filled.every((t) => /^\d+$/.test(t.trim()));
  const left = empty.length === 1 && isWhole && total <= 100 ? { name: empty[0][0], label: empty[0][1], percent: 100 - total } : undefined;
  const isAmberAlone = canBeAmberAlone && filled.length === 1 && typed.amber.trim() !== "";
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-medium">Trichomes, in percent</legend>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        On the buds, not the sugar leaves. Check a few, top and lower, in white light. A good guess is fine.
      </p>
      <div className="flex flex-wrap gap-3">
        {TRICHOMES.map(([name, label]) => (
          <label key={name} className="flex flex-col gap-1">
            <span className="text-sm">{label}</span>
            <input
              name={name}
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              step={1}
              value={typed[name]}
              onChange={(e) => onType(name, e.target.value)}
              className={`${inputClass} w-24`}
            />
          </label>
        ))}
      </div>
      {left && (
        <button
          type="button"
          onClick={(e) => {
            // The button goes, so a keyboard's place goes to the box it filled.
            e.currentTarget.closest("fieldset")?.querySelector<HTMLInputElement>(`input[name="${left.name}"]`)?.focus();
            onType(left.name, String(left.percent));
          }}
          className="self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
        >
          {left.label} is the other {left.percent}%
        </button>
      )}
      <p role="status" className="text-sm text-zinc-600 empty:hidden dark:text-zinc-400">
        {filled.length === 0 || isAmberAlone || left
          ? null
          : total !== 100
            ? `${total}% so far. All three add up to 100.`
            : filled.length < 3 && "Type 0 for the ones that are empty."}
      </p>
    </fieldset>
  );
}

/** 1 to 10 as buttons, for scoring many plants in a row (T307): a list takes three taps each time. */
export function TapScore({ name, label, was, words, value, onPick }: {
  name: string;
  label: string;
  /** What's saved already. */
  was?: string;
  words: (typeof SCORE_WORDS)[keyof typeof SCORE_WORDS];
  value: string;
  onPick: (value: string) => void;
}) {
  const id = useId();
  return (
    <fieldset aria-describedby={id} className="flex min-w-0 flex-col gap-1">
      <legend className="text-sm font-medium">
        {label}
        {was && <span className="font-normal text-green-700"> · saved: {was}</span>}
      </legend>
      <div className="grid grid-cols-5 gap-2">
        {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((n) => (
          <label
            key={n}
            className="relative flex min-h-11 items-center justify-center rounded border border-zinc-300 has-checked:bg-zinc-900 has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-disabled:opacity-50 dark:border-zinc-700 dark:has-checked:bg-zinc-100 dark:has-checked:text-zinc-900"
          >
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onPick(n)} className="sr-only" />
            {n}
          </label>
        ))}
      </div>
      <p id={id} className="text-sm text-zinc-600 dark:text-zinc-400">
        {words.how && `${words.how}. `}1 {words[1]}, 5 {words[5]}, 10 {words[10]}.
      </p>
      {value && (
        <button
          type="button"
          onClick={(e) => {
            // The button goes, so a keyboard's place goes back to the numbers.
            e.currentTarget.closest("fieldset")?.querySelector("input")?.focus();
            onPick("");
          }}
          className="self-start text-sm underline"
        >
          Clear {label.toLowerCase()}
        </button>
      )}
    </fieldset>
  );
}

/** How a batch rates on one thing. Terps also have what they smell like. */
export function RatingInput({ aspect, isFix, score, smell, cloudy }: {
  aspect: RatingAspect;
  /** Changing a saved one, so it can't be empty. */
  isFix?: boolean;
  score?: number | null;
  smell?: string | null;
  /** Trichomes only. */
  cloudy?: number | null;
}) {
  const words = useScoreWords();
  if (aspect === "amber") return <TrichomesInput amber={score} cloudy={cloudy} isFix={isFix} />;
  return (
    <>
      <Scores
        name={aspect}
        label={ASPECT_NAMES[aspect]}
        words={words[aspect]}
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

/** A new training, and whether to ask how it responded (T27). */
export function TrainingInput() {
  return (
    <>
      <TrainingPick />
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" name="noResponse" />
        Don&apos;t ask how it responded
      </label>
    </>
  );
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
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        It shows on Home until you mark it as cleared up, or the batch is harvested. Seen it again? Log it again: it joins the one that&apos;s open.
      </p>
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
      <HowBad />
    </>
  );
}

/** How bad a problem is and where (T252). The same one again joins the open one, so it shows if it got worse. */
function HowBad({ score, plantPart }: { score?: number | null; plantPart?: PlantPart | null }) {
  return (
    <div className="flex flex-wrap gap-3">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">How bad? (optional)</span>
        <select name="howBad" defaultValue={score ?? ""} className={inputClass}>
          <option value="">Not said</option>
          {Object.entries(SEVERITY).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Where? (optional)</span>
        <select name="plantPart" defaultValue={plantPart ?? ""} className={inputClass}>
          <option value="">Not said</option>
          {Object.entries(PLANT_PARTS).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
    </div>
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
  event: { type: string; score?: number | null; cloudyPercent?: number | null; plantPart?: PlantPart | null; weightGrams?: number | null } & Omit<DryFields, "weightGrams"> & { review?: SmokeFields["review"] | null; reviewer?: string | null };
}) {
  const { type, aspect, detail, score } = event;
  if (type === "rating") return <RatingInput aspect={aspect as RatingAspect} isFix score={score} smell={detail} cloudy={event.cloudyPercent} />;
  if (type === "problem") {
    return (
      <>
        {problemPick(aspect as ProblemAspect, detail)}
        <HowBad score={score} plantPart={event.plantPart} />
      </>
    );
  }
  if (type === "smoke_review") return <SmokeInput event={{ review: event.review ?? {}, reviewer: event.reviewer, detail }} />;
  if (type === "dry_done") return <JudgedInput event={event} />;
  if (type === "jar") return <JarFixInput event={event as Partial<JarFields>} />;
  if (isExtract(type)) return <ExtractInput type={type} event={event} />;
  if (isDryWeight(type)) return <DryWeightInput type={type} event={event} />;
  if (type === "follow_up") return <ResponseInput defaultValue={score ? String(score) : "none"} />;
  return <TrainingPick defaultValue={detail} />;
}
