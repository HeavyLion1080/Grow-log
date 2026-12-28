"use client";

import Link from "next/link";
import { useState } from "react";
import { batchCount } from "../../batches/batch-count";
import { deviceTimeZone, useToday } from "../../batches/use-today";
import { useSave } from "../../save-form";
import { tapLinkClass } from "../../tap-size";
import { skipQuestion } from "../actions";
import { isQuestion, isScoreQuestion, type Question, questionName, QUESTIONS, questionsLeft, type QuestionPlant } from "../hunt-questions";

const quietClass = "rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";

/** What the hunt still asks this week (T310), by question, each with its plants. */
export function ThisWeek({ huntId, plants, skipped, skippedOn }: {
  huntId: string;
  plants: QuestionPlant[];
  /** Turned off for the whole hunt, and for one plant. */
  skipped: string[];
  skippedOn: { batchId: string; name: string; question: string }[];
}) {
  // Empty on the server, which doesn't know the device's day or time zone.
  const today = useToday();
  const [said, setSaid] = useState("");
  const { error, pending, submit } = useSave(skipQuestion, () => {});
  if (!today || plants.length === 0) return null;
  const clock = { day: today, timeZone: deviceTimeZone() };
  const left = plants.map((plant) => ({ plant, questions: questionsLeft(plant, clock) }));
  const toScore = left.filter((l) => l.questions.some(isScoreQuestion)).length;
  const asked = QUESTIONS.flatMap((question) => {
    const on = left.filter((l) => l.questions.includes(question)).map((l) => l.plant);
    return on.length > 0 ? [{ question, on }] : [];
  });
  const off = [
    ...skipped.filter(isQuestion).map((question) => ({ question, batchId: "", name: "" })),
    ...skippedOn.flatMap((s) => (isQuestion(s.question) ? [{ ...s, question: s.question }] : [])),
  ];
  const isGrowing = plants.some((p) => p.isAsked && ["Seedling", "Veg", "Flower"].includes(p.stage ?? ""));

  const skip = (question: Question, batchId: string, isSkipped: boolean) => {
    setSaid(`${questionName(question)} ${isSkipped ? "isn't asked any more" : "is asked again"}.`);
    const form = new FormData();
    form.set("huntId", huntId);
    form.set("batchId", batchId);
    form.set("question", question);
    form.set("isSkipped", isSkipped ? "on" : "");
    submit(form);
  };
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">This week</h2>
      {asked.length === 0 && <p className="text-sm text-zinc-600 dark:text-zinc-400">Nothing left to answer right now.</p>}
      {toScore > 0 && (
        <Link href={`/hunts/${huntId}/score?week=1`} className={`${tapLinkClass} self-start font-medium`}>
          Score {batchCount(toScore)} for this week
        </Link>
      )}
      {asked.length > 0 && (
        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {asked.map(({ question, on }) => (
            <details key={question}>
              <summary>
                {questionName(question)} ({on.length})
              </summary>
              <ul className="flex flex-col gap-1 pb-3">
                {on.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4">
                    <Link href={`/batches/${p.id}`} className={`${tapLinkClass} min-w-0 wrap-anywhere`}>
                      {p.name}, {p.label}
                    </Link>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => skip(question, p.id, true)}
                      aria-label={`Don't ask ${questionName(question)} for ${p.name}, ${p.label}`}
                      className={quietClass}
                    >
                      Don&apos;t ask
                    </button>
                  </li>
                ))}
                <li className="pt-1">
                  <button type="button" disabled={pending} onClick={() => skip(question, "", true)} className={quietClass}>
                    Don&apos;t ask this for any plant
                  </button>
                </li>
              </ul>
            </details>
          ))}
        </div>
      )}
      {/* The button that was tapped is gone, so a screen reader needs to hear it. */}
      <p role="status" className="text-sm empty:hidden">
        {!pending && !error && said}
      </p>
      {error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {isGrowing && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Also look for pests, mold, herms and odd growth, and log what you find on the plant&apos;s page.
        </p>
      )}
      {off.length > 0 && (
        <details>
          <summary className="text-sm">Not asked ({off.length})</summary>
          <ul className="flex flex-col gap-1">
            {off.map(({ question, batchId, name }) => (
              <li key={`${question}:${batchId}`} className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
                <span className="min-w-0 wrap-anywhere">
                  {questionName(question)}
                  {batchId ? ` for ${name}` : " for any plant"}
                </span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => skip(question, batchId, false)}
                  aria-label={`Ask ${questionName(question)}${batchId ? ` for ${name}` : ""} again`}
                  className={quietClass}
                >
                  Ask again
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
