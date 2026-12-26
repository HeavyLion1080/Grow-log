"use client";

import { useState } from "react";
import { BatchLink, SplitParts } from "../batch-links";
import { EstimatedTag } from "../estimated-tag";
import { EVENT_NAMES } from "../event-names";
import { fixLabel } from "../fix-label";
import { formatDay } from "../moved-start-note";
import { fixCount, type TimelineItem } from "../timeline";
import { useToday } from "../use-today";
import { formatGrams } from "../weights";
import { tagClass } from "../tag-class";
import { WEIGHED_AS_NAMES } from "@/db/weighed-as";

/** Every event on a batch, newest first. Voided ones are hidden until they're asked for. */
export function TimelineList({ items }: { items: TimelineItem[] }) {
  const [showVoided, setShowVoided] = useState(false);
  // Empty on the server, which doesn't know the device's time zone, so dates are filled in later.
  const today = useToday();
  const hasVoided = items.some((i) => i.voided);
  // The grower's own fixes only (T54): what the app changed along with them shows, uncounted.
  const ownFixes = fixCount(items);

  return (
    <div className="flex flex-col gap-3">
      {hasVoided && (
        <button
          type="button"
          onClick={() => setShowVoided(!showVoided)}
          className="self-start text-sm underline"
        >
          {showVoided ? "Hide" : "Show"} fixes{ownFixes > 0 && ` (${ownFixes})`}
        </button>
      )}
      <ol className="flex flex-col gap-3">
        {items
          .filter((item) => showVoided || !item.voided)
          .map((item) => (
            <li
              key={item.id}
              className="border-l-2 border-zinc-300 pl-3 text-sm dark:border-zinc-700"
            >
              <div className={item.voided && "text-zinc-500 line-through"}>
                <span className="font-medium">
                  <ItemName item={item} />
                </span>
                {today && ` · ${formatDay(item.occurredAt)}`}
                {item.isEstimated && <EstimatedTag />}
                {/* Its text was fixed (T164). The old text is under Show fixes. */}
                {item.isEdited && <span className={`${tagClass} ml-1`}>edited</span>}
                {item.notes && (
                  <p className="whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">
                    {item.notes}
                  </p>
                )}
              </div>
              {item.voided && (
                <p className="whitespace-pre-wrap text-zinc-500">
                  {/* Told apart from the grower's own fixes at a glance (T54, T53). */}
                  {item.voided.isAppChange && (
                    <span className={`${tagClass} mr-1`}>changed along with it</span>
                  )}
                  <FixText item={item} />
                  {today && ` · fixed ${fixedAt(item.voided.at)}`}
                  {item.voided.reason && `: ${item.voided.reason}`}
                </p>
              )}
              {item.loggedOn && item.type !== "split" && (
                <p className="text-zinc-500">Before the split, on {item.loggedOn.label}</p>
              )}
            </li>
          ))}
      </ol>
    </div>
  );
}

/** When a fix was made (T53), e.g. "Dec 22, 2026, 6:40 PM", in the device's time zone. */
function fixedAt(at: Date): string {
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${formatDay(at)}, ${time}`;
}

function FixText({ item }: { item: TimelineItem }) {
  const fix = fixLabel(item);
  return (
    <>
      {fix?.text}
      {fix?.isEstimated && <EstimatedTag />}
    </>
  );
}

function ItemName({ item }: { item: TimelineItem }) {
  if (item.type === "split" && item.loggedOn) {
    return (
      <>
        Split from <BatchLink {...item.loggedOn} />
      </>
    );
  }
  if (item.splitInto) {
    return (
      <>
        Split into <SplitParts parts={item.splitInto} />
      </>
    );
  }
  return (
    <>
      {EVENT_NAMES[item.type]}
      {item.zoneName && ` to ${item.zoneName}`}
      {item.lossCount !== null &&
        ` of ${item.lossCount} ${item.lossCount === 1 ? "plant" : "plants"}`}
      {item.weightGrams !== null && `, ${formatGrams(item.weightGrams)}`}
      {item.weighedAs && <span className={`ml-2 ${tagClass}`}>{WEIGHED_AS_NAMES[item.weighedAs]}</span>}
    </>
  );
}
