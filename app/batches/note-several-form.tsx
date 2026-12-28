"use client";

import { isPutAway } from "./batch-status";
import Link from "next/link";
import { startTransition, useRef, useState, useTransition, type ReactNode } from "react";
import { useSaveAction } from "@/app/save-form";
import { TagPicker } from "../notes/tag-picker";
import type { Recipe } from "../recipes/recipes";
import { tapLinkClass } from "../tap-size";
import { noteBatches, seeBatches, undoNotes, waterBatches, type NoteBatchesState } from "./actions";
import { BatchChecklist, BatchRow, tickedWith, type RowBatch } from "./batch-checklist";
import { batchAndPlantCount, batchCount, plantTotal } from "./batch-count";
import type { RoomOption } from "./batch-form";
import { BatchNames } from "./batch-names";
import type { FilterBatch, PhenoRef } from "./batch-view";
import { ProblemInput, RatingInput, TrainingInput } from "./see-inputs";
import { RATING_ASPECTS } from "@/db/see-and-do";
import { FormBar, KeepInView } from "./form-bar";
import { formatCalendarDay } from "./format-day";
import { MAX_NOTES_LENGTH } from "./limits";
import { HiddenTicks, useListFilter } from "./list-filter";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { WaterFields } from "./water-fields";
import { canWater, couldWater, sameAgain } from "./watering";

type Watered = Parameters<typeof sameAgain>[0][number];
type SeveralBatch = FilterBatch & RowBatch & Watered & { earlierWatered?: Watered["lastWatered"] };
type Props = {
  /** Every current batch. Only those that match the page's search and filters are listed. */
  batches: SeveralBatch[];
  /** The archived and split batches, for useListFilter. */
  others: PhenoRef[];
  rooms: RoomOption[];
};

/** What was saved, and how many ticked batches the filter hid. */
type FormState = NoteBatchesState & {
  hiddenCount?: number;
  /** No answer came, e.g. no signal, or the database failed, so the notes may be saved already. */
  isUnanswered?: boolean;
};

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** Logs one note on every ticked batch (T59), e.g. gnats in a whole room. */
export function NoteSeveralForm(props: Props & { onClose: () => void }) {
  return (
    <LogSeveralForm
      {...props}
      save={noteBatches}
      words={{
        title: "One note on several batches",
        what: "note",
        verb: "noted",
        button: "Add to",
        saved: "Added to",
      }}
      fields={() => (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">What did you notice or do?</span>
            <textarea name="notes" rows={4} required maxLength={MAX_NOTES_LENGTH} className={inputClass} />
            <span className="text-xs text-zinc-500">Saved on every batch you tick.</span>
          </label>
          <TagPicker />
        </>
      )}
    />
  );
}

/** Logs one watering or feeding by hand on the ticked batches (T117), also on just one. */
export function WaterSeveralForm({
  recipes,
  startIds,
  ...props
}: Props & { recipes: Recipe[]; /** Ticked already, e.g. a whole table from its room's page. */ startIds?: string[]; onClose: () => void }) {
  return (
    <LogSeveralForm
      {...props}
      isListed={(b, day) => couldWater(b, day, deviceTimeZone())}
      startIds={startIds}
      hasWateringId
      save={waterBatches}
      words={{ title: "Log a watering or feeding", what: "watering", verb: "watered", button: "Log watering on", saved: "Watered" }}
      fields={(ticked) => (
        <>
          <WaterFields recipes={recipes} plants={plantTotal(ticked)} again={[sameAgain(ticked), sameAgain(ticked.map((b) => ({ lastWatered: b.earlierWatered })))].filter((a) => a !== undefined)} />
          {props.batches.some((b) => b.stage === "Drying" && b.plantCount > 0) && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Forgot one from before a harvest? Pick its date, and the batches that were harvested after it are listed too.
            </p>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Notes (optional)</span>
            <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
          </label>
        </>
      )}
    />
  );
}

const SEEN = {
  training: { label: "Training", what: "training" },
  problem: { label: "Pest or problem", what: "problem" },
  rating: { label: "Rating", what: "rating" },
};

/** Logs the same training, problem or rating on every ticked batch (T251), e.g. a table that was topped. */
export function SeeSeveralForm({ batches, ...props }: Props & { startIds?: string[]; onClose: () => void }) {
  // On training, unless nothing it's for could be trained, e.g. a table that's drying.
  const [type, setType] = useState<keyof typeof SEEN>(() =>
    batches.some((b) => canWater(b) && (!props.startIds || props.startIds.includes(b.id))) ? "training" : "problem",
  );
  return (
    <LogSeveralForm
      {...props}
      batches={batches}
      // Only growing plants are trained. Mold can show up in the dry too.
      isListed={(b) => type !== "training" || canWater(b)}
      idsPerBatch={RATING_ASPECTS.length}
      save={seeBatches}
      words={{ title: "One training, problem or rating on several batches", what: SEEN[type].what, verb: "logged", button: "Log on", saved: "Logged on" }}
      fields={() => (
        <>
          <fieldset className="flex flex-wrap gap-x-6">
            <legend className="text-sm font-medium">What do you want to log?</legend>
            {(Object.keys(SEEN) as (keyof typeof SEEN)[]).map((t) => (
              <label key={t} className="flex min-h-11 items-center gap-2">
                <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} />
                {SEEN[t].label}
              </label>
            ))}
          </fieldset>
          {type === "training" && (
            <>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Only growing batches are listed.</p>
              <TrainingInput />
            </>
          )}
          {type === "problem" && <ProblemInput />}
          {type === "rating" && (
            <>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Every batch you tick gets the same numbers. Rate what you want and leave the rest.
                Frost, density, stacking and trichomes are only for batches that have been in flower.
              </p>
              {RATING_ASPECTS.map((aspect) => (
                <RatingInput key={aspect} aspect={aspect} />
              ))}
            </>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">{type === "rating" ? "Notes (optional, saved with the first rating)" : "Notes (optional)"}</span>
            <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
          </label>
        </>
      )}
    />
  );
}

type Words = {
  title: string;
  /** "note", in messages. */
  what: string;
  /** "noted", for batches the filter hides. */
  verb: "noted" | "watered" | "logged";
  /** Before the count, on the button and once it's saved. */
  button: string;
  saved: string;
};

function LogSeveralForm({
  batches: all,
  others: notCurrent,
  isListed,
  rooms,
  startIds,
  hasWateringId,
  idsPerBatch = 1,
  save: send,
  words,
  fields,
  onClose,
}: Props & {
  startIds?: string[];
  /** Left out of the list if it says no, on the picked day. */
  isListed?: (batch: SeveralBatch, day: string) => boolean;
  hasWateringId?: boolean;
  /** More than one if a batch can get several events, like a few ratings. */
  idsPerBatch?: number;
  save: (formData: FormData) => Promise<NoteBatchesState>;
  words: Words;
  /** The boxes above the date, given what's ticked. */
  fields: (ticked: SeveralBatch[]) => ReactNode;
  onClose: () => void;
}) {
  // Also the ones the filter hides now, so a grower can tick one room, then another.
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(new Set(startIds));
  const [pickedDate, setPickedDate] = useState<string>();
  const today = useToday();
  const batches = isListed ? all.filter((b) => isListed(b, pickedDate ?? today)) : all;
  // The ones not listed too: the filter has to know their strains, or a link to one only they have matches everything.
  const others = [...notCurrent, ...all.filter((b) => !batches.includes(b))];
  const { matching, isFiltered, filterName, stage } = useListFilter(batches, others, rooms);

  const ticked = matching.filter((b) => tickedIds.has(b.id));
  const hiddenCount = batches.filter((b) => tickedIds.has(b.id)).length - ticked.length;
  // The question is about these batches and this day, so changing either takes it away.
  const askedKey = [pickedDate ?? today, ...ticked.map((b) => b.id)].join(" ");
  const [askedFor, setAskedFor] = useState("");
  // What was sent last. After no answer only this can be sent again, with the same IDs, so the notes
  // are never saved twice, and nothing can be changed until there's an answer.
  const lastSent = useRef<FormData>(undefined);

  const [state, save, pending] = useSaveAction(
    async (_prev: FormState, formData: FormData): Promise<FormState> => {
      const result = await send(formData).catch(() => undefined);
      if (result && !result.isUnsure) return { ...result, hiddenCount };
      return {
        error: `${result ? "Something went wrong" : "No answer from the app"}, so the ${words.what} may be saved already. Try again: that never saves it twice.`,
        isUnanswered: true,
        hiddenCount,
      };
    },
    {},
  );
  const isLocked = pending || state.isUnanswered === true;
  const warning = askedFor === askedKey && !pending ? state.warning : undefined;

  if (state.saved) {
    return (
      <KeepInView key="saved">
        <Saved words={words} saved={state.saved} hiddenCount={state.hiddenCount ?? 0} onClose={onClose} />
      </KeepInView>
    );
  }

  const tick = (ids: string[], isTicked: boolean) =>
    setTickedIds((prev) => tickedWith(prev, ids, isTicked));
  // Dried ones are folded away on the list, so Tick all leaves them out, like in Move several.
  const tickable = matching.filter((b) => isPutAway(stage) || !isPutAway(b.stage));
  const isAllTicked = tickable.every((b) => tickedIds.has(b.id));
  const driedCount = matching.length - tickable.length;

  return (
    <KeepInView key="form">
      <form
        // Not action={save}: React clears the form after an action, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          if (state.isUnanswered && lastSent.current) {
            const again = lastSent.current;
            startTransition(() => save(again));
            return;
          }
          const formData = new FormData(e.currentTarget);
          formData.set("timeZone", deviceTimeZone());
          formData.set("acceptedWarning", warning?.key ?? "");
          if (hasWateringId) formData.set("wateringId", crypto.randomUUID());
          for (const b of ticked) {
            formData.append("note", [b.id, ...Array.from({ length: idsPerBatch }, () => crypto.randomUUID())].join(":"));
          }
          lastSent.current = formData;
          setAskedFor(askedKey);
          startTransition(() => save(formData));
        }}
        className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
      >
        <h2 tabIndex={-1} className="font-medium">{words.title}</h2>

        {/* Too long for the bar, so the page goes to it instead. */}
        {warning && (
          <KeepInView on={warning}>
            <p className="text-sm text-amber-700 dark:text-amber-500">
              {formatCalendarDay(warning.day)} is before the start date of{" "}
              <BatchNames batches={warning.batches} />, which is only a guess. The start would move
              back to fit the {words.what}, and day counts from it would change. Check the date, or save it
              anyway.
            </p>
          </KeepInView>
        )}

        {/* Nothing changed while saving would count, or after no answer. */}
        <fieldset disabled={isLocked} className="contents">
          {fields(ticked)}

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Date</span>
            <input
              name="date"
              type="date"
              required
              max={today || undefined}
              value={pickedDate ?? today}
              onChange={(e) => setPickedDate(e.target.value)}
              className={`${inputClass} self-start`}
            />
          </label>

          <p className="text-sm font-medium">Which batches?</p>
          {isFiltered && (
            <p className="text-sm text-zinc-600 wrap-anywhere dark:text-zinc-400">
              {matching.length === 0
                ? `No batches match ${filterName}. Change the search or filters below to list some.`
                : `Only batches matching ${filterName} are listed: ${matching.length} of ${batches.length}.`}
            </p>
          )}
          {isFiltered && tickable.length > 1 && (
            <button
              type="button"
              onClick={() => tick(tickable.map((b) => b.id), !isAllTicked)}
              className="min-h-11 self-start text-sm underline"
            >
              {isAllTicked ? "Untick" : "Tick"} all {tickable.length} listed
              {driedCount > 0 && ` (not the ${driedCount} dried)`}
            </button>
          )}

          <BatchChecklist
            items={matching.map((b) => ({
              value: b.id,
              zoneId: b.zoneId,
              isMother: b.isMother,
              plantCount: b.plantCount,
              isLeftOut: !isPutAway(stage) && isPutAway(b.stage),
              content: <BatchRow batch={b} />,
            }))}
            rooms={rooms}
            name="batchId"
            ticked={tickedIds}
            onTick={tick}
            // A note is often about a whole room.
            ticksRooms
          />
        </fieldset>

        <FormBar
          buttons={
            <>
              <button
                type="submit"
                disabled={pending || (ticked.length === 0 && !state.isUnanswered)}
                className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {pending
                  ? "Saving…"
                  : state.isUnanswered
                    ? "Try again"
                    : ticked.length === 0
                    ? "Tick some batches"
                    : warning
                      ? "Save anyway"
                      : `${words.button} ${batchAndPlantCount(ticked.length, plantTotal(ticked))}`}
              </button>
              <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
                Cancel
              </button>
            </>
          }
        >
          {state.error && !pending && (
            <p role="alert" className="text-sm text-red-600">
              {state.error}
            </p>
          )}
          {warning && (
            <p role="status" className="text-sm text-amber-700 dark:text-amber-500">
              A guessed start date would move back on {batchCount(warning.batches.length)}. See the
              top of the form.
            </p>
          )}
          <TestDatabaseNote />
          <HiddenTicks count={hiddenCount} verb={words.verb} />
        </FormBar>
      </form>
    </KeepInView>
  );
}

function Saved({
  words,
  saved: { eventIds, batches, plants, movedStarts },
  hiddenCount,
  onClose,
}: {
  words: Words;
  saved: NonNullable<NoteBatchesState["saved"]>;
  hiddenCount: number;
  onClose: () => void;
}) {
  const [undone, setUndone] = useState<{ ok?: boolean; error?: string }>({});
  const [pending, startUndo] = useTransition();
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
      <p role="status" className="text-green-700">
        {undone.ok
          ? `Undone. The ${words.what} no longer counts on ${batchCount(batches)}.`
          : `${words.saved} ${batchAndPlantCount(batches, plants)}.`}
      </p>
      {!undone.ok && <HiddenTicks count={hiddenCount} verb={words.verb} isSaved />}
      {movedStarts > 0 && (
        <p className="text-amber-700 dark:text-amber-500">
          {undone.ok
            ? `The guessed start date of ${batchCount(movedStarts)} stays where it moved to.`
            : `The start date was only a guess for ${batchCount(movedStarts)}, so it moved back to fit. It's still tagged as estimated.`}
        </p>
      )}
      {undone.error && !pending && (
        <p role="alert" className="text-red-600">
          {undone.error}
        </p>
      )}
      {!undone.ok && (
        <>
          {words.what === "note" && (
            <p>
              <Link href="/notes" className={tapLinkClass}>
                See all notes
              </Link>
            </p>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startUndo(async () => {
                const result = await undoNotes(eventIds).catch(() => ({
                  error: "No answer from the app. Try again.",
                }));
                startUndo(() => setUndone(result));
              })
            }
            className="self-start underline"
          >
            {pending ? "Undoing…" : "Undo"}
          </button>
        </>
      )}
      <button type="button" onClick={onClose} disabled={pending} className="self-start underline">
        Close
      </button>
    </div>
  );
}
