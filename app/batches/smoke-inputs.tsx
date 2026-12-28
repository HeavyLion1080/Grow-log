"use client";

import type { ReactNode } from "react";
import { MAX_DETAIL } from "@/db/see-and-do";
import { MAX_REVIEWER, SMOKE_HINTS, SMOKE_NAMES, SMOKE_PARTS, SMOKE_PICKS, type SmokeItem, type SmokePick } from "@/db/smoke-review";
import { Scores } from "./scores";
import { isPick, isScore, picksOf, type SmokeFields } from "./smoke";

/** The names reviews were saved with before, to pick from. On the batch page only. */
export const REVIEWERS_LIST = "reviewers";

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

function Words({ name, label, placeholder, value }: { name: string; label: string; placeholder: string; value?: string | null }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <input name={name} maxLength={MAX_DETAIL} placeholder={placeholder} defaultValue={value ?? undefined} className={inputClass} />
    </label>
  );
}

function PickInput({ pick, picked }: { pick: SmokePick; picked: string[] }) {
  const { name, choices, isSeveral }: { name: string; choices: Record<string, string>; isSeveral?: true } = SMOKE_PICKS[pick];
  if (!isSeveral) {
    return (
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{name}</span>
        <select name={`smoke-${pick}`} defaultValue={picked[0] ?? ""} className={`${inputClass} self-start`}>
          <option value="">Not said</option>
          {Object.entries(choices).map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <fieldset>
      <legend className="text-sm font-medium">{name}</legend>
      <div className="flex flex-wrap gap-x-6">
        {Object.entries(choices).map(([key, text]) => (
          <label key={key} className="flex min-h-11 items-center gap-2">
            <input type="checkbox" name={`smoke-${pick}`} value={key} defaultChecked={picked.includes(key)} />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Item({ item, event }: { item: SmokeItem; event?: Partial<SmokeFields> }): ReactNode {
  if (isPick(item)) return <PickInput pick={item} picked={picksOf(event?.review, item)} />;
  if (item === "detail") return <Words name="tastesLike" label="What it tastes like" placeholder="Gas, citrus" value={event?.detail} />;
  if (item === "aftertaste_like") {
    return <Words name="smoke-aftertaste_like" label="What the aftertaste is like" placeholder="Earthy, sweet" value={event?.review?.more?.aftertaste_like} />;
  }
  return (
    <Scores
      name={item}
      label={SMOKE_NAMES[item]}
      hint={SMOKE_HINTS[item]}
      empty="Not rated"
      defaultValue={event?.review?.[item] ? String(event.review[item]) : undefined}
    />
  );
}

/** A smoke review (T29, T313), also to fix one: `event` is what it says now. */
export function SmokeInput({ event }: { event?: Partial<SmokeFields> }) {
  const review = event?.review;
  // One from before T313 has a single score for its look, so it isn't asked in parts too.
  const isAsked = (item: SmokeItem) => (review?.look ? (item !== "frost" && item !== "color") || review[item] !== undefined : item !== "look");
  const isSaid = (item: SmokeItem) => (isScore(item) ? review?.[item] !== undefined : item !== "detail" && review?.more?.[item] !== undefined);
  return (
    <>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Rate what you want and leave the rest.</p>
      {SMOKE_PARTS.map(({ title, quick, more }, i) => {
        const isLast = i === SMOKE_PARTS.length - 1;
        const hidden = more.filter(isAsked);
        return (
          <fieldset key={title} className="flex min-w-0 flex-col gap-3">
            <legend className="mb-2 font-medium">{title}</legend>
            {quick.filter(isAsked).map((item) => (
              <Item key={item} item={item} event={event} />
            ))}
            {hidden.length > 0 && (
              <details open={hidden.some(isSaid) || (isLast && Boolean(event?.reviewer))}>
                <summary className="text-sm" aria-label={`More on ${title.toLowerCase()}`}>
                  More
                </summary>
                <div className="flex flex-col gap-3 pt-1">
                  {hidden.map((item) => (
                    <Item key={item} item={item} event={event} />
                  ))}
                  {isLast && (
                    <label className="flex flex-col gap-1">
                      <span className="text-sm font-medium">Someone else smoked it? Their name</span>
                      <input
                        name="reviewer"
                        maxLength={MAX_REVIEWER}
                        list={REVIEWERS_LIST}
                        autoComplete="off"
                        defaultValue={event?.reviewer ?? undefined}
                        className={inputClass}
                      />
                    </label>
                  )}
                </div>
              </details>
            )}
          </fieldset>
        );
      })}
    </>
  );
}
