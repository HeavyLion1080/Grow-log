"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { tapLinkClass } from "../../tap-size";
import { BatchLink, SplitParts } from "../batch-links";
import { EstimatedTag } from "../estimated-tag";
import { EVENT_NAMES } from "../event-names";
import { fixLabel } from "../fix-label";
import { formatDay, formatDayTime } from "../format-day";
import { formatHeight } from "../growth";
import { fixCount, foldRuns, type TimelineItem } from "../timeline";
import { deviceTimeZone, useToday } from "../use-today";
import { photoGroups, type PhotoGroup, type ShownPhoto } from "../../photos/photo-rules";
import { PhotoRow } from "../../photos/photo-row";
import type { About } from "../../photos/about";
import { formatCalendarDay } from "../format-day";
import { daysBetween, hasDayCount, isUnknownStart, stageDayLabel, stageDayRangeLabel, stagePeriods, type NotedEvent } from "../day-counter";
import { dayIn } from "../event-time";
import { formatGrams } from "../weights";
import { tagClass } from "../tag-class";
import { WEIGHED_AS_NAMES } from "@/db/weighed-as";

/** Every event on a batch, newest first. Voided ones are hidden until they're asked for. */
export function TimelineList({ items, plantOf = {}, photos = [], about = [], history = [] }: { items: TimelineItem[]; /** The plant an event was about (T113), by the event's ID. */ plantOf?: Record<string, { id: string; code: number }>; photos?: ShownPhoto[]; /** What photos can go with (T335). */ about?: About[]; /** For the stage and day of each photo. */ history?: NotedEvent[] }) {
  const [showVoided, setShowVoided] = useState(false);
  // Empty on the server, which doesn't know the device's time zone, so dates are filled in later.
  const today = useToday();
  const hasVoided = items.some((i) => i.voided);
  // The grower's own fixes only (T54): what the app changed along with them shows, uncounted.
  const ownFixes = fixCount(items);
  // Photos go by day on this device, so they show once that's known.
  // One that goes with something shown here stands under it (T335), the rest by day.
  const rootOf = new Map(about.map((a) => [a.eventId, a.id]));
  const roots = new Set(items.flatMap((i) => (i.voided ? [] : (rootOf.get(i.id) ?? []))));
  const isUnder = (p: ShownPhoto) => !!p.eventId && roots.has(p.eventId);
  const under = today ? Map.groupBy(photos.filter(isUnder), (p) => p.eventId!) : new Map<string, ShownPhoto[]>();
  const photosOf = (item: TimelineItem) => (item.voided ? undefined : under.get(rootOf.get(item.id) ?? ""));
  const groups = today ? photoGroups(photos.filter((p) => !isUnder(p)), deviceTimeZone()) : [];
  const shown = items.filter((item) => showVoided || !item.voided);
  // Each group of photos goes before the first entry that's older.
  const before = (item: TimelineItem | undefined, newer: TimelineItem | undefined) =>
    groups.filter((g) => (!item || g.takenAt >= item.occurredAt) && (!newer || g.takenAt < newer.occurredAt));
  const rows = foldRuns(shown, (item, newer) => before(item, newer).length > 0 || !!photosOf(item) || (!!newer && !!photosOf(newer)));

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
        {rows.map((row, i) => (
          <Fragment key={row[0].id}>
            {before(row[0], rows[i - 1]?.at(-1)).map((g) => (
              <PhotoItem key={g.key} group={g} history={history} about={about} />
            ))}
            {row.length === 1 ? (
              <Entry item={row[0]} today={today} plant={plantOf[row[0].id]} photos={photosOf(row[0])} about={about} />
            ) : (
              <li className="border-l-2 border-zinc-300 pl-3 text-sm dark:border-zinc-700">
                <details>
                  <summary>
                    <span className="font-medium">
                      {row.length} {row[0].type === "watered" ? "waterings" : "jar openings and checks"}
                    </span>
                    {today && ` · ${daySpan(row)}`}
                  </summary>
                  <ol className="flex flex-col gap-3 pt-2">
                    {row.map((item) => (
                      <Entry key={item.id} item={item} today={today} plant={plantOf[item.id]} />
                    ))}
                  </ol>
                </details>
              </li>
            )}
          </Fragment>
        ))}
        {before(undefined, shown.at(-1)).map((g) => (
          <PhotoItem key={g.key} group={g} history={history} about={about} />
        ))}
      </ol>
    </div>
  );
}

/** From the oldest to the newest of a folded run. */
function daySpan(row: TimelineItem[]): string {
  const [from, to] = [formatDay(row.at(-1)!.occurredAt), formatDay(row[0].occurredAt)];
  return from === to ? to : `${from} to ${to}`;
}

function Entry({ item, today, plant, photos, about }: { photos?: ShownPhoto[]; about?: About[]; item: TimelineItem; today: string; plant?: { id: string; code: number } }) {
  return (
    <li
      className="border-l-2 border-zinc-300 pl-3 text-sm dark:border-zinc-700"
    >
      <div className={item.voided && "text-zinc-500 line-through"}>
        <span className="font-medium">
          <ItemName item={item} />
        </span>
        {today && ` · ${formatDay(item.occurredAt)}`}
        {item.isEstimated && <EstimatedTag />}
        {/* Its text was fixed (T164). The old text is under Show fixes. */}
        {plant && (
          <>
            {" · "}
            <Link href={`/plants/${plant.id}`} className={tapLinkClass}>
              Plant {plant.code}
            </Link>
          </>
        )}
        {item.isEdited && <span className={`${tagClass} ml-1`}>edited</span>}
        {item.notes && (
          <p className="whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">
            {item.notes}
          </p>
        )}
        {item.tags && (
          <p className="flex flex-wrap gap-x-4">
            {/* Every note with the tag, on every batch (T61). */}
            {item.tags.map((t) => (
              <Link
                key={t.id}
                href={`/notes?tag=${t.id}`}
                className={tapLinkClass}
                aria-label={`Notes tagged ${t.name}`}
              >
                {t.name}
              </Link>
            ))}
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
          {today && ` · fixed ${formatDayTime(item.voided.at)}`}
          {item.voided.reason && `: ${item.voided.reason}`}
        </p>
      )}
      {photos && <PhotoRow photos={photos} label={`Photo of ${photoTitle(item)}`} about={about} />}
      {item.loggedOn && item.type !== "split" && (
        <p className="text-zinc-500">Before the split, on {item.loggedOn.label}</p>
      )}
    </li>
  );
}

const photoTitle = (item: TimelineItem) => item.title ?? item.task?.name ?? EVENT_NAMES[item.type];

/** The photos of one day (T31), e.g. "Photos: top bud · Dec 3, 2026 · Flower day 45". */
function PhotoItem({ group, history, about }: { group: PhotoGroup; history: NotedEvent[]; about: About[] }) {
  const { day, caption, plant, photos } = group;
  const timeZone = deviceTimeZone();
  const period = stagePeriods(history.filter((e) => dayIn(timeZone, e.occurredAt) <= day)).at(-1);
  const isUnknown = period && isUnknownStart(period.start);
  const title = `${photos.length === 1 ? "Photo" : "Photos"}${caption ? `: ${caption}` : ""}${plant ? ` of Plant ${plant.code}` : ""}`;
  return (
    <li className="border-l-2 border-zinc-300 pl-3 text-sm dark:border-zinc-700">
      <span className="font-medium">{title}</span> · {formatCalendarDay(day)}
      {period &&
        ` · ${isUnknown ? stageDayRangeLabel(period.stage, []) : stageDayLabel(period.stage, daysBetween(dayIn(timeZone, period.startedAt), day) + 1)}`}
      {period && !isUnknown && hasDayCount(period.stage) && period.isEstimated && <EstimatedTag />}
      <PhotoRow photos={photos} label={`${title}, ${formatCalendarDay(day)}`} about={about} />
      {photos[0].loggedOn && <p className="text-zinc-500">Before the split, on {photos[0].loggedOn}</p>}
    </li>
  );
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
  if (item.title) return item.title;
  if (item.task) {
    return (
      <>
        {item.task.name} <span className={tagClass}>{item.task.isSkipped ? "task skipped" : "task"}</span>
        {item.training && <span className={`${tagClass} ml-1`}>training: {item.training}</span>}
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
      {item.heightCm != null && `, ${formatHeight(item.heightCm)}`}
      {item.weighedAs && <span className={`ml-2 ${tagClass}`}>{WEIGHED_AS_NAMES[item.weighedAs]}</span>}
      {item.judged && <span className={`ml-2 ${tagClass}`}>{item.judged}</span>}
    </>
  );
}
