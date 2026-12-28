"use client";

import Link from "next/link";
import { batchCount } from "../batches/batch-count";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { lostBackups, questionName, QUESTIONS, questionsLeft, type QuestionPlant } from "../hunts/hunt-questions";
import { tapLinkClass } from "../tap-size";

/** Each hunt with something left to answer this week (T310), or a pheno that lost its last backup (T322). */
export function HuntLines({ hunts }: { hunts: { id: string; name: string; plants: QuestionPlant[] }[] }) {
  // Empty on the server, which doesn't know the device's day or time zone.
  const today = useToday();
  if (!today) return null;
  const clock = { day: today, timeZone: deviceTimeZone() };
  const lines = hunts.flatMap(({ id, name, plants }) => {
    const left = plants.map((p) => questionsLeft(p, clock)).filter((q) => q.length > 0);
    const lost = lostBackups(plants, clock);
    return left.length + lost.length > 0 ? [{ id, name, lost, count: left.length, asked: QUESTIONS.filter((q) => left.some((l) => l.includes(q))) }] : [];
  });
  if (lines.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-medium">Pheno hunts this week</h2>
      <ul>
        {lines.map(({ id, name, lost, count, asked }) => (
          <li key={id}>
            <Link href={`/hunts/${id}`} className={`${tapLinkClass} wrap-anywhere`}>
              {name}{count > 0 && `: ${batchCount(count)} to look at`}
            </Link>
            {lost.map((p) => (
              <p key={p.name} className="text-sm text-amber-700 dark:text-amber-500">
                {p.name} has no backup left.{" "}
                {p.isLate ? "A cut taken this late has to reveg first. You can also reveg the plant after harvest." : "Take a cut while you can."}
              </p>
            ))}
            {count > 0 && <p className="text-sm text-zinc-600 dark:text-zinc-400">{asked.map(questionName).join(", ")}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
