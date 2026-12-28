"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MAX_DETAIL, RATING_ASPECTS, type RatingAspect } from "@/db/see-and-do";
import { fixDetails, seeBatches } from "../../../batches/actions";
import { plantCountLabel } from "../../../batches/batch-count";
import { dayIn } from "../../../batches/event-time";
import { KeepInView } from "../../../batches/form-bar";
import { formatCalendarDay } from "../../../batches/format-day";
import { MAX_NOTES_LENGTH } from "../../../batches/limits";
import { useScoreWords } from "../../../batches/score-words";
import { TapScore, TrichomeBoxes } from "../../../batches/see-inputs";
import { StageDay } from "../../../batches/stage-day";
import { tagClass } from "../../../batches/tag-class";
import { TestDatabaseNote } from "../../../batches/test-database";
import { deviceTimeZone, useToday } from "../../../batches/use-today";
import { tapLinkClass } from "../../../tap-size";
import { inRooms, type ZonePlace } from "../../../weigh/weigh-rows";
import { weekScoresToAsk, type WeekPlant } from "../../hunt-questions";
import {
  askedOf,
  type Box,
  type Draft,
  firstScored,
  fixBoxes,
  isEmpty,
  isScored,
  readDraft,
  savedText,
  scoreName,
  type ScorePlant,
  scoresOn,
  settled,
  typedScores,
  without,
} from "../../score-walk";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const mainClass =
  "min-h-12 rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";
const choiceClass =
  "min-h-11 rounded border border-zinc-300 px-3 py-1 text-sm aria-pressed:bg-zinc-900 aria-pressed:text-white dark:border-zinc-700 dark:aria-pressed:bg-zinc-100 dark:aria-pressed:text-zinc-900";

type Plant = ScorePlant & WeekPlant & { plantCount: number; isStageStartEstimated: boolean; isControl: boolean };
type Drafts = Record<string, Draft>;

/** How many plants are scored again at the end. */
const AGAIN = 5;
/** The rating that has to show up, and the ones a change replaces. */
type Landing = { added?: string; changed: string[] };

const NO_ANSWER = "No answer from the app, so this may be saved already. Try again: that never saves it twice.";

const toForm = (entries: Iterable<readonly [string, string]>) => {
  const form = new FormData();
  for (const [name, value] of entries) form.append(name, value);
  return form;
};

export function ScoreScreen({ huntId, plants, places, roomOrder }: {
  huntId: string;
  plants: Plant[];
  places: [string, ZonePlace][];
  roomOrder: string[];
}) {
  const today = useToday();
  // Undefined for what fits each plant's stage, or for what's left of its week.
  const [picked, setPicked] = useState<RatingAspect[]>();
  // Opened with ?week=1 (T310): only what wasn't scored yet this week.
  const [isWeek, setIsWeek] = useState(false);
  const [pickedDay, setPickedDay] = useState<string>();
  // Kept here and not in the boxes, so another room, a folded plant or a reload never loses them.
  const [kept, setKept] = useState<Drafts>({});
  // The day they were typed for, so ones from yesterday aren't saved as today's.
  const [keptDay, setKeptDay] = useState<string>();
  const [isRestored, setIsRestored] = useState(false);
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const [pickedRoomId, setPickedRoomId] = useState<string>();
  // Undefined opens the first plant that's left, "" none, and null is past the last one.
  const [openId, setOpenId] = useState<string | null>();
  // Goes up when a card is opened by a tap or by "next", so it scrolls into view then and not while typing.
  const [opened, setOpened] = useState(0);
  // The first plants once more: a fixed list and day from when it was started, also past midnight.
  const [look, setLook] = useState<{ ids: string[]; day: string }>();
  // Saved, but the page with the new scores isn't here yet. On a slow signal it comes after the last save.
  const [landing, setLanding] = useState<Record<string, Landing>>({});
  const isStarted = useRef(false);

  // On every visit, since Next can show this page again: for the other link or on another day it starts
  // over, and back from a batch it stays as it was.
  const openedAs = useRef("");
  useEffect(() => {
    const isNow = new URLSearchParams(window.location.search).has("week");
    const as = `${isNow} ${dayIn(deviceTimeZone(), new Date())}`;
    if (openedAs.current === as) return;
    openedAs.current = as;
    queueMicrotask(() => {
      setIsWeek(isNow);
      setPicked(undefined);
      setPickedDay(undefined);
      setLook(undefined);
      setOpenId(undefined);
    });
  }, []);

  // Also on the phone itself, since it can drop a page in the background or lose its signal.
  const storeKey = `score-walk:${huntId}`;
  useEffect(() => {
    // Once: Next can show a page it kept again, and that has the newest.
    if (isStarted.current) return;
    isStarted.current = true;
    queueMicrotask(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(storeKey) ?? "null") as { day: string; drafts: Drafts } | null;
        if (saved) {
          setKept((now) => ({ ...saved.drafts, ...now }));
          setKeptDay(saved.day);
        }
      } catch {
        // Storage can be off, or hold something unreadable. The walk works without it.
      }
      setIsRestored(true);
    });
  }, [storeKey]);
  const hasKept = Object.keys(kept).length > 0;
  const day = look?.day ?? pickedDay ?? (hasKept ? keptDay : undefined) ?? today;
  useEffect(() => {
    if (!isRestored) return;
    try {
      if (hasKept) localStorage.setItem(storeKey, JSON.stringify({ day, drafts: kept }));
      else localStorage.removeItem(storeKey);
    } catch {
      // Same as above.
    }
  }, [isRestored, hasKept, storeKey, day, kept]);

  // Empty on the server, which doesn't know the device's day or time zone.
  if (!today || !isRestored) return <p className="text-zinc-500">Loading plants…</p>;

  const timeZone = deviceTimeZone();
  const clock = { day, timeZone };
  const byId = new Map(plants.map((p) => [p.id, p]));
  const placeMap = new Map(places);
  // Also in what's kept, or a change that turned out to be saved would come back on another day.
  const settledNow = Object.entries(kept).flatMap(([id, draft]): [string, Draft][] => {
    const plant = byId.get(id);
    const now = plant && !saving.has(id) ? settled(draft, plant, clock) : draft;
    return now ? [[id, now]] : [];
  });
  if (settledNow.length !== Object.keys(kept).length || settledNow.some(([id, draft]) => kept[id] !== draft)) {
    setKept(Object.fromEntries(settledNow));
  }
  const again = look?.ids;
  const draftOf = (plant: Plant): Draft | undefined => kept[plant.id];
  const isLanding = (plant: Plant) => {
    const { added, changed } = landing[plant.id] ?? { changed: [] };
    const has = (id: string) => plant.ratings.some((r) => r.id === id);
    return (added !== undefined && !has(added)) || changed.some(has);
  };
  const asked = new Map(plants.map((p) => [p.id, isWeek && !picked ? weekScoresToAsk(p, clock) : askedOf(p, picked, clock)]));
  const counted = plants.filter((p) => asked.get(p.id)!.length > 0 || kept[p.id]);
  const notAsked = plants.length - counted.length;
  const isDone = (p: Plant) => isLanding(p) || isScored(p, asked.get(p.id)!, clock);
  const done = counted.filter(isDone);
  const unsaved = plants.filter((p) => draftOf(p));
  // Split, harvested or taken out since, so there's nowhere to save them.
  const lost = Object.entries(kept).filter(([id]) => !byId.has(id));

  const rooms = inRooms(counted.map((batch) => ({ batch })), placeMap, roomOrder);
  const room = rooms.find((r) => r.id === pickedRoomId) ?? rooms[0];
  const inOrder = rooms.flatMap((r) => r.rows.map(({ batch }) => ({ plant: batch, roomId: r.id })));
  const listed = again ? again.flatMap((id) => byId.get(id) ?? []) : (room?.rows.map((r) => r.batch) ?? []);
  const open = openId === undefined ? listed.find((p) => again || !isDone(p))?.id : openId;

  const putDraft = (id: string, draft: Draft | undefined) =>
    setKept((all) => {
      const next = { ...all };
      if (draft) next[id] = draft;
      else delete next[id];
      return next;
    });

  const landed = (id: string, more: Partial<Landing>) =>
    setLanding((all) => ({ ...all, [id]: { ...(all[id] ?? { changed: [] }), ...more } }));
  const openCard = (id: string | null) => {
    setOpenId(id);
    setOpened((n) => n + 1);
  };

  function type(plant: Plant, box: Box, aspect: RatingAspect | undefined, text: string) {
    const draft = draftOf(plant) ?? { typed: {}, fixes: {} };
    // What it's changing is settled when the score is first typed: one another phone gives later is its own.
    const was = aspect && !typedScores(draft).includes(aspect) ? scoresOn(plant, clock).get(aspect) : undefined;
    const fixes = { ...draft.fixes, ...(was && { [was.aspect]: was }) };
    const next = { typed: { ...draft.typed, [box]: text }, fixes };
    if (!hasKept) setKeptDay(day);
    // Stays open, also if another phone scores it meanwhile.
    setOpenId(plant.id);
    putDraft(plant.id, isEmpty(next) ? undefined : next);
  }

  function changeDay(next: string | undefined) {
    const nextDay = next ?? today;
    setPickedDay(next);
    setKeptDay(nextDay);
    // Another day has other scores to change.
    setKept((all) =>
      Object.fromEntries(
        Object.entries(all).map(([id, draft]) => {
          const plant = byId.get(id);
          if (!plant || draft.sent) return [id, draft];
          const saved = scoresOn(plant, { day: nextDay, timeZone });
          const fixes = Object.fromEntries(typedScores(draft).flatMap((a) => (saved.has(a) ? [[a, saved.get(a)!]] : [])));
          return [id, { typed: draft.typed, fixes }];
        }),
      ),
    );
  }

  /** Saves one plant: its new scores together, then each changed one. What fails stays, with why. */
  async function save(plant: Plant, start: Draft, isAccepted: boolean) {
    let draft: Draft = start;
    const read = readDraft(draft);
    if (read.error !== undefined && !draft.sent) return putDraft(plant.id, { ...draft, error: read.error });
    const typed = typedScores(draft);
    const fresh = typed.filter((a) => !draft.fixes[a]);
    if (fresh.length > 0 || draft.sent) {
      const sent: [string, string][] = draft.sent ?? [
        ["type", "rating"],
        ["date", day],
        ["timeZone", timeZone],
        ["notes", draft.typed.notes ?? ""],
        // Only from the card that showed it.
        ["acceptedWarning", (isAccepted && draft.warning?.key) || ""],
        // An ID for each score it could have, made here so sending it again saves it once.
        ["note", [plant.id, ...RATING_ASPECTS.map(() => crypto.randomUUID())].join(":")],
        ...Object.entries("fresh" in read ? read.fresh : {}),
      ];
      draft = { typed: draft.typed, fixes: draft.fixes, sent };
      putDraft(plant.id, draft);
      const result = await seeBatches(toForm(sent)).catch(() => ({ error: NO_ANSWER, isUnsure: true }) as const);
      if (!("saved" in result) || !result.saved) {
        const { error } = result;
        return putDraft(plant.id, {
          typed: draft.typed,
          fixes: draft.fixes,
          error,
          // One that may be saved stays so until it's sure, e.g. if the app got locked in between.
          ...((result.isUnsure || (start.sent && !("warning" in result && result.warning))) && { sent }),
          ...("warning" in result && { warning: result.warning }),
        });
      }
      landed(plant.id, { added: result.saved.eventIds[0] });
      const rest = without(draft, fresh);
      putDraft(plant.id, rest);
      if (!rest) return;
      draft = rest;
    }
    const rest = readDraft(draft);
    const changed = "changed" in rest ? rest.changed : [];
    // The same number again is nothing to save.
    let left = without(draft, typedScores(draft).filter((a) => !changed.some((c) => c.aspect === a)));
    putDraft(plant.id, left);
    const errors: string[] = [];
    const done: string[] = [];
    for (const was of changed) {
      const boxes = Object.entries(fixBoxes(draft, was)) as [string, string][];
      const notes = fresh.length === 0 ? (draft.typed.notes ?? "") : "";
      const result = await fixDetails(
        toForm([["batchId", was.batchId], ["eventId", was.id], ["notes", notes], ...boxes]),
      ).catch(() => ({ ok: false, error: NO_ANSWER }));
      if (result.ok) {
        done.push(was.id);
        landed(plant.id, { changed: [...done] });
        left = left && without(left, [was.aspect]);
      } else errors.push(`${scoreName(was.aspect)}: ${result.error ?? "Couldn't change it."}`);
    }
    putDraft(plant.id, left && { ...left, ...(errors.length > 0 && { error: errors.join(" ") }) });
  }

  /** One after another. Their boxes are locked meanwhile, so what's sent is what's on screen. */
  async function saveAll(these: Plant[], isAccepted = false) {
    const todo = these.flatMap((plant) => {
      const draft = draftOf(plant);
      return draft && !saving.has(plant.id) ? [{ plant, draft }] : [];
    });
    setSaving((now) => new Set([...now, ...todo.map((t) => t.plant.id)]));
    for (const { plant, draft } of todo) {
      await save(plant, draft, isAccepted);
      setSaving((now) => new Set([...now].filter((id) => id !== plant.id)));
    }
  }

  /** The next plant to open: the next of the five, or the next that's not scored, also in another room. */
  function goNext(plant: Plant) {
    if (again) return openCard(again.slice(again.indexOf(plant.id) + 1).find((id) => byId.has(id)) ?? null);
    const at = inOrder.findIndex((r) => r.plant.id === plant.id);
    const next = [...inOrder.slice(at + 1), ...inOrder.slice(0, at)].find((r) => !isDone(r.plant) && !draftOf(r.plant));
    if (next) setPickedRoomId(next.roomId);
    openCard(next?.plant.id ?? null);
  }

  function saveAndNext(plant: Plant) {
    const draft = draftOf(plant);
    if (!draft) return goNext(plant);
    const { error } = readDraft(draft);
    if (error !== undefined && !draft.sent) return putDraft(plant.id, { ...draft, error });
    void saveAll([plant], true);
    // A failed one says so in its row and in the bar, so there's no waiting for a slow signal.
    goNext(plant);
  }

  const buttons = picked ?? RATING_ASPECTS.filter((a) => [...asked.values()].some((list) => list.includes(a)));
  const failed = unsaved.filter((p) => draftOf(p)?.error || draftOf(p)?.warning || draftOf(p)?.sent);
  const waiting = unsaved.filter((p) => !saving.has(p.id) && !draftOf(p)?.warning);
  const warned = unsaved.find((p) => draftOf(p)?.warning && p.id !== open);
  const isOver = again && openId === null;

  return (
    <div className="flex flex-col gap-6">
      {!again && (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">What to score</p>
            <div role="group" aria-label="What to score" className="flex flex-wrap gap-2">
              {RATING_ASPECTS.map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-pressed={buttons.includes(a)}
                  onClick={() => setPicked(buttons.includes(a) ? buttons.filter((b) => b !== a) : [...buttons, a])}
                  className={choiceClass}
                >
                  {scoreName(a)}
                </button>
              ))}
            </div>
            {picked ? (
              <button type="button" onClick={() => setPicked(undefined)} className="self-start text-sm underline">
                {isWeek ? "Back to what's left this week" : "Back to what fits each plant"}
              </button>
            ) : (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {isWeek ? "Each plant is only asked what's left this week." : "Each plant is asked what fits its stage."} Tap to change it for all of them.
              </p>
            )}
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Scored on</span>
            <input
              type="date"
              required
              max={today}
              value={day}
              disabled={saving.size > 0}
              onChange={(e) => changeDay(e.target.value || undefined)}
              className={`${inputClass} self-start`}
            />
          </label>
          {day !== today && (
            <p className="text-sm text-amber-700 dark:text-amber-500">
              Scores go on {formatCalendarDay(day)}, not today.
              {!pickedDay && " That's the day the unsaved ones were typed."}
            </p>
          )}

          {rooms.length > 1 && (
            <div role="group" aria-label="Room" className="flex flex-wrap gap-2">
              {rooms.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={r.id === room?.id}
                  onClick={() => {
                    setPickedRoomId(r.id);
                    setOpenId(undefined);
                  }}
                  className={choiceClass}
                >
                  {r.name} ({r.rows.filter((row) => !isDone(row.batch)).length} left)
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {again && (
        <KeepInView on={isOver}>
          <p role="status" className="text-sm">
            {isOver
              ? "That's all of them. The scores you changed keep the old one in the plant's history."
              : `The first ${again.length} again, now that you've seen them all. Change what looks off now, and leave the rest empty.`}
          </p>
        </KeepInView>
      )}
      {plants.length === 0 && <p className="text-zinc-500">No plants in this hunt are growing right now.</p>}
      {notAsked > 0 && !again && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {notAsked} {notAsked === 1 ? "batch isn't" : "batches aren't"} listed:{" "}
          {picked?.length === 0
            ? "pick what to score."
            : isWeek && !picked
              ? "scored this week already, or not asked."
              : "not in flower yet, so none of these scores fit."}{" "}
          {isWeek && !picked && (
            <button type="button" onClick={() => setIsWeek(false)} className="underline">
              Show all
            </button>
          )}
        </p>
      )}

      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {listed.map((plant) => (
          <li key={plant.id} className="py-2">
            <PlantCard
              plant={plant}
              zone={plant.zoneId ? placeMap.get(plant.zoneId) : undefined}
              clock={clock}
              asked={asked.get(plant.id)!}
              draft={draftOf(plant)}
              isOpen={plant.id === open}
              opened={openId === plant.id ? opened : 0}
              isLanding={isLanding(plant)}
              isSaving={saving.has(plant.id)}
              isAgain={again !== undefined}
              onOpen={(isOpen) => (isOpen ? openCard(plant.id) : setOpenId(""))}
              onType={(box, aspect, text) => type(plant, box, aspect, text)}
              onSave={() => saveAndNext(plant)}
              onDrop={() => putDraft(plant.id, undefined)}
            />
          </li>
        ))}
      </ul>

      {lost.length > 0 && (
        <div className="flex flex-col items-start gap-1 text-sm text-amber-700 dark:text-amber-500">
          <p>
            Scores typed for {lost.length === 1 ? "a batch that isn't" : `${lost.length} batches that aren't`} on this
            walk anymore weren&apos;t saved. It was split, harvested or taken out.
          </p>
          <button type="button" onClick={() => lost.forEach(([id]) => putDraft(id, undefined))} className="underline">
            Drop them
          </button>
        </div>
      )}

      {/* At the bottom of the screen, so what's left is in view from any plant. */}
      {counted.length > 0 && (
        <div className="sticky bottom-0 -mx-6 flex flex-col gap-2 border-t border-zinc-200 bg-background px-6 py-3 dark:border-zinc-800">
          <p role="status" className="text-sm">
            {done.length} of {counted.length} scored{" "}
            {day === today ? "today" : <span className="text-amber-700 dark:text-amber-500">on {formatCalendarDay(day)}</span>}
            {failed.length > 0 && <span className="text-red-600"> · {failed.length} not saved</span>}
          </p>
          <div className="flex flex-wrap gap-2 empty:hidden">
            {waiting.some((p) => p.id !== open) && (
              <button type="button" onClick={() => void saveAll(waiting)} className={mainClass}>
                {failed.length === waiting.length ? "Try again" : "Save all"} ({waiting.length})
              </button>
            )}
            {warned && (
              <button
                type="button"
                onClick={() => {
                  setPickedRoomId(inOrder.find((r) => r.plant.id === warned.id)?.roomId);
                  openCard(warned.id);
                }}
                className={choiceClass}
              >
                Check the date of {warned.name}
              </button>
            )}
            {again ? (
              <button
                type="button"
                onClick={() => {
                  setLook(undefined);
                  setOpenId(null);
                }}
                className={choiceClass}
              >
                {isOver ? "Back to all plants" : "Finish now"}
              </button>
            ) : (
              done.length > AGAIN && (
                <button
                  type="button"
                  onClick={() => {
                    setLook({ ids: firstScored(done, clock, AGAIN), day });
                    setOpenId(undefined);
                  }}
                  className={choiceClass}
                >
                  Score the first {AGAIN} again
                </button>
              )
            )}
          </div>
          <TestDatabaseNote />
        </div>
      )}
    </div>
  );
}

function PlantCard({ plant, zone, clock, asked, draft, isOpen, opened, isLanding, isSaving, isAgain, onOpen, onType, onSave, onDrop }: {
  plant: Plant;
  zone?: ZonePlace;
  clock: { day: string; timeZone: string };
  asked: RatingAspect[];
  draft?: Draft;
  isOpen: boolean;
  /** Changes when it's opened by a tap or by "next", so it may have to scroll into view. */
  opened: number;
  /** Saved, with the page's own scores still on their way. */
  isLanding: boolean;
  isSaving: boolean;
  isAgain: boolean;
  onOpen: (isOpen: boolean) => void;
  onType: (box: Box, aspect: RatingAspect | undefined, text: string) => void;
  onSave: () => void;
  onDrop: () => void;
}) {
  const words = useScoreWords();
  const [hasNote, setHasNote] = useState(false);
  const headingRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const heading = headingRef.current;
    if (!opened || !heading) return;
    const { top } = heading.getBoundingClientRect();
    if (top < 0 || top > window.innerHeight * 0.4) heading.scrollIntoView({ block: "start" });
    // The button that was tapped went with the last card, and a keyboard or screen reader's place with it.
    heading.focus({ preventScroll: true });
  }, [opened]);
  const saved = scoresOn(plant, clock);
  const typed = typedScores(draft);
  const texts = RATING_ASPECTS.flatMap((a) => savedText(plant, a, clock) ?? []);
  const missing = saved.size > 0 ? asked.filter((a) => !saved.has(a)) : [];
  // Also what it has or what was typed, whatever is picked now, so nothing is hidden.
  const boxes = RATING_ASPECTS.filter((a) => asked.includes(a) || saved.has(a) || typed.includes(a));
  const last = plant.ratings.findLast((r) => asked.includes(r.aspect) && dayIn(clock.timeZone, r.occurredAt) < clock.day);
  const daysAgo = last && Math.round((Date.parse(clock.day) - Date.parse(dayIn(clock.timeZone, last.occurredAt))) / 86_400_000);
  // Given on another phone after this one was typed.
  const since = isSaving || draft?.sent ? [] : typed.filter((a) => saved.has(a) && !draft?.fixes[a]);
  const isLocked = isSaving || isLanding || draft?.sent !== undefined;
  const isOnlyChanges = typed.length > 0 && typed.every((a) => draft?.fixes[a]);

  const heading = (
    <button
      ref={headingRef}
      type="button"
      aria-expanded={isOpen}
      onClick={() => onOpen(!isOpen)}
      className="flex w-full scroll-mt-4 flex-col items-start justify-center py-1 text-left"
    >
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{plant.name}</span>
        <span className="text-sm text-zinc-500">{plant.label}</span>
        {plant.isControl && <span className={tagClass}>Control</span>}
      </span>
      <span className="text-sm text-zinc-600 dark:text-zinc-400">
        {zone ? `${zone.tableName} · ${zone.label}` : "No zone yet"} · {plantCountLabel(plant.plantCount)} ·{" "}
        <StageDay stage={plant.stage} startedAt={plant.stageStartedAt} isEstimated={plant.isStageStartEstimated} />
      </span>
      <span className="text-sm">
        {isLanding ? (
          <span className="text-green-700">Saved</span>
        ) : texts.length > 0 ? (
          <span className="text-green-700">{texts.join(" · ")}</span>
        ) : (
          <span className="text-zinc-500">
            {daysAgo ? `Last scored ${daysAgo} ${daysAgo === 1 ? "day" : "days"} before` : "Not scored yet"}
          </span>
        )}
        {missing.length > 0 && !isLanding && <span className="text-zinc-500"> · no {missing.map((a) => scoreName(a).toLowerCase()).join(", ")}</span>}
      </span>
      {isSaving ? (
        <span className="text-sm">Saving…</span>
      ) : (
        draft && (
          <span className={`text-sm ${draft.error ? "text-red-600" : "text-amber-700 dark:text-amber-500"}`}>
            {draft.error || draft.warning ? "Not saved: tap to see why" : "Typed, not saved yet"}
          </span>
        )
      )}
    </button>
  );
  if (!isOpen) return heading;

  return (
    <div className="flex flex-col">
      {heading}
      <div className="flex flex-col gap-4 py-2">
        <Link href={`/batches/${plant.id}`} className={`${tapLinkClass} self-start text-sm`}>
          Open this batch
        </Link>
        {since.length > 0 && (
          <p className="text-sm text-amber-700 dark:text-amber-500">
            Also scored on another phone: {since.map((a) => savedText(plant, a, clock)).join(", ")}. Saving adds yours, so both count.
          </p>
        )}
        {/* What was sent has to go again as it was, so it can't change until there's an answer. */}
        <fieldset disabled={isLocked} className="flex min-w-0 flex-col gap-5">
          <legend className="sr-only">Scores for {plant.name} {plant.label}</legend>
          {boxes.map((a) => {
            const was = savedText(plant, a, clock)?.replace(`${scoreName(a)} `, "");
            if (a === "amber") {
              return (
                <div key={a} className="flex flex-col gap-1">
                  <TrichomeBoxes
                    typed={{ clear: draft?.typed.clear ?? "", cloudy: draft?.typed.cloudy ?? "", amber: draft?.typed.amber ?? "" }}
                    onType={(name, text) => onType(name, a, text)}
                  />
                  {was && <p className="text-sm text-green-700">Saved (clear/cloudy/amber): {was}</p>}
                </div>
              );
            }
            return (
              <div key={a} className="flex flex-col gap-2">
                <TapScore
                  name={`${plant.id} ${a}`}
                  label={scoreName(a)}
                  was={was}
                  words={words[a]}
                  value={draft?.typed[a] ?? ""}
                  onPick={(text) => onType(a, a, text)}
                />
                {a === "terps" && (
                  <label className="flex flex-col gap-1">
                    <span className="text-sm">What it smells like (optional)</span>
                    <input
                      type="text"
                      maxLength={MAX_DETAIL}
                      placeholder={saved.get(a)?.detail ?? "Gas, citrus"}
                      value={draft?.typed.smell ?? ""}
                      onChange={(e) => onType("smell", a, e.target.value)}
                      className={inputClass}
                    />
                  </label>
                )}
              </div>
            );
          })}
          {/* Notes go with new scores. Changing one keeps the notes it has. */}
          {(hasNote && saved.size === 0) || draft?.typed.notes ? (
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">{isOnlyChanges ? "Why it changed (optional)" : "Notes (optional)"}</span>
              <textarea
                rows={2}
                maxLength={MAX_NOTES_LENGTH}
                value={draft?.typed.notes ?? ""}
                onChange={(e) => onType("notes", undefined, e.target.value)}
                className={inputClass}
              />
            </label>
          ) : (
            saved.size === 0 && (
              <button type="button" onClick={() => setHasNote(true)} className="self-start text-sm underline">
                Add note
              </button>
            )
          )}
        </fieldset>
        {!isSaving && draft?.error && (
          <p role="alert" className="text-sm text-red-600">
            {draft.error}
          </p>
        )}
        {!isSaving && draft?.warning && (
          <p role="alert" className="text-sm text-amber-700 dark:text-amber-500">
            {formatCalendarDay(draft.warning.day)} is before this plant&apos;s start date, which is only a guess. The
            start would move back to fit, and day counts from it would change. Check the date at the top, or save it anyway.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={isSaving || (isLanding && draft !== undefined)} onClick={onSave} className={mainClass}>
            {isSaving
              ? "Saving…"
              : draft?.sent
                ? "Try again"
                : draft?.warning
                  ? "Save anyway"
                  : draft
                    ? "Save and next"
                    : isAgain
                      ? "Leave it, next"
                      : "Skip"}
          </button>
          {draft && (draft.sent || draft.error || draft.warning) && !isSaving && (
            <button type="button" onClick={onDrop} className="px-2 text-sm underline">
              Empty this card
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
