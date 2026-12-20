"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { WeighedAs } from "@/db/weighed-as";
import { logEvent, type LogEventState } from "../batches/actions";
import { EstimatedTag } from "../batches/estimated-tag";
import { gramsText, readWeight, wetWeightText } from "../batches/harvest-weight";
import { formatDay } from "../batches/moved-start-note";
import { StageDay } from "../batches/stage-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { rememberWeighedAs, useWeighedAs, WeighedAsField } from "../batches/weight-fields";
import { byZone, harvestedOn, matches, type InFlower, type ZoneOption } from "./harvest-list";

// text-base: an iPhone zooms in on any smaller field.
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-900";

type FlowerBatch = InFlower & {
  plantCount: number;
  stageStartedAt?: Date;
  isStageStartEstimated: boolean;
};
type Harvest = {
  id: string;
  name: string;
  label: string;
  occurredAt: Date;
  isEstimated: boolean;
  weightGrams: number | null;
  weighedAs: WeighedAs | null;
};
type Props = { inFlower: FlowerBatch[]; harvests: Harvest[]; zones: ZoneOption[] };

/** What was typed for a batch, and how saving it went. */
type Row = {
  weight: string;
  isSaving?: boolean;
  /** Saving takes long, so the signal is probably gone. */
  isSlow?: boolean;
  error?: string;
  warning?: string;
  /** Set once it's harvested. The row stays in its place, so the list never moves under a thumb. */
  done?: { text: string; savedOn?: string; batch: FlowerBatch };
};
const EMPTY: Row = { weight: "" };
const SLOW_AFTER_MS = 10_000;
const MAX_UNSAVED_NAMES = 3;

/** A picked day (YYYY-MM-DD) as a date on this device. */
const dateOf = (day: string) => new Date(`${day}T12:00:00`);

/**
 * Harvests one batch after another: type a weight, tap Save, and the next field is ready. Each
 * batch is saved by itself, so a lost connection never costs more than the one being saved.
 */
export function HarvestScreen({ inFlower, harvests, zones }: Props) {
  const today = useToday();
  const [pickedDate, setPickedDate] = useState<string>();
  const day = pickedDate ?? today;
  const weighedAs = useWeighedAs();
  const [search, setSearch] = useState("");
  // Kept here and not in each row, so a search that hides a row doesn't lose what was typed.
  const [rows, setRows] = useState<ReadonlyMap<string, Row>>(new Map());
  // What still has to be said about a batch once its row is gone or empty.
  const [notices, setNotices] = useState<{ id: string; text: string }[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  /** The field being typed in, so it isn't called unsaved yet. */
  const [activeId, setActiveId] = useState<string>();
  /** The picked date right now, for a save that was sent before it changed. */
  const pickedDateRef = useRef<string>(undefined);

  // Next keeps this page's state when the grower opens another one. Coming back starts with a clean
  // list, so a harvest that was voided in the meantime has a field again.
  useEffect(
    () => () => {
      setRows((prev) => new Map([...prev].filter(([, r]) => !r.done)));
      setNotices([]);
    },
    [],
  );

  const setRow = (id: string, row: Row | undefined) =>
    setRows((prev) => {
      const next = new Map(prev);
      if (row) next.set(id, row);
      else next.delete(id);
      return next;
    });
  const notify = (id: string, text: string) =>
    setNotices((prev) => [...prev.filter((n) => n.id !== id), { id, text }]);

  function changeDate(date: string) {
    setPickedDate(date || undefined);
    pickedDateRef.current = date || undefined;
    // A warning was about the old date, so the new one has to be checked again.
    setRows(
      (prev) =>
        new Map([...prev].map(([id, r]) => [id, { ...r, error: undefined, warning: undefined }])),
    );
  }

  /** Runs inside the tap on Save: an iPhone only keeps the keyboard open if nothing was awaited. */
  function focusNext(id: string) {
    if (search.trim()) {
      searchRef.current?.focus();
      searchRef.current?.select();
      return;
    }
    const inputs = [
      ...(listRef.current?.querySelectorAll<HTMLInputElement>("input[data-batch]") ?? []),
    ];
    const index = inputs.findIndex((i) => i.dataset.batch === id);
    inputs
      .slice(index + 1)
      .find((i) => !i.value)
      ?.focus();
  }

  async function save(batch: FlowerBatch, row: Row) {
    if (row.isSaving || row.done) return;
    const { weight, warning } = row;
    const read = readWeight(weight);
    if (read.error !== undefined) {
      setRow(batch.id, { weight, error: read.error });
      return;
    }
    setRow(batch.id, { weight, isSaving: true });
    setNotices((prev) => prev.filter((n) => n.id !== batch.id));
    focusNext(batch.id);

    const formData = new FormData();
    formData.set("batchId", batch.id);
    formData.set("type", "harvested");
    formData.set("date", day);
    formData.set("timeZone", deviceTimeZone());
    formData.set("weight", weight);
    formData.set("weighedAs", weighedAs);
    // Sends back the warning that was on screen, so a different one still gets shown.
    formData.set("acceptedWarning", warning ?? "");

    const sentFor = pickedDateRef.current;
    const slow = setTimeout(
      () =>
        setRows((prev) => {
          const now = prev.get(batch.id);
          return now?.isSaving ? new Map(prev).set(batch.id, { ...now, isSlow: true }) : prev;
        }),
      SLOW_AFTER_MS,
    );
    let result: LogEventState;
    try {
      result = await logEvent(formData);
      clearTimeout(slow);
    } catch {
      clearTimeout(slow);
      // The save can have worked, with only its answer lost. Saving again is safe either way.
      setRow(batch.id, {
        weight,
        error:
          "Couldn't tell if this saved. Check your signal and tap Save again. It won't be logged twice.",
      });
      return;
    }

    const name = `${batch.name} (${batch.label})`;
    const typed = gramsText(read.grams);
    if (result.ok) {
      // Still in flower if it has a later stage event, so then the row starts over.
      setRow(
        batch.id,
        result.hasLaterStage
          ? undefined
          : { weight, done: { text: `Saved, ${typed}`, savedOn: day, batch } },
      );
      if (result.hasLaterStage) {
        notify(
          batch.id,
          `${name} was saved, but its stage didn't change because it has a later stage event.`,
        );
      } else if (result.startMovedTo) {
        notify(
          batch.id,
          `${name} was saved. Its start date was only a guess, so it moved back to ${formatDay(result.startMovedTo)} to fit.`,
        );
      }
    } else if (result.isAlreadyHarvested) {
      // With the typed weight, since the plant may be hung by now and can't be weighed again.
      setRow(batch.id, { weight, done: { text: "Already harvested", batch } });
      notify(batch.id, `${name}: ${result.error} You typed ${typed}.`);
    } else if (result.warning && pickedDateRef.current !== sentFor) {
      setRow(batch.id, { weight, error: "Not saved, because the date was changed. Tap Save again." });
    } else {
      setRow(batch.id, { weight, error: result.error, warning: result.warning });
    }
  }

  const done = day ? harvestedOn(harvests, day, deviceTimeZone()) : [];
  // Harvested ones stay in their place until the grower leaves the page.
  const harvestedHere = [...rows.values()].flatMap((r) => (r.done ? [r.done] : []));
  const inFlowerIds = new Set(inFlower.map((b) => b.id));
  const listed = [
    ...inFlower,
    ...harvestedHere.map((d) => d.batch).filter((b) => !inFlowerIds.has(b.id)),
  ];
  const groups = byZone(
    listed.filter((b) => matches(search, b)),
    zones,
  );
  // Saved, but the page hasn't loaded them again yet.
  const notLoaded = harvestedHere.filter((d) => inFlowerIds.has(d.batch.id));
  const doneCount = done.length + notLoaded.filter((d) => d.savedOn === day).length;
  const unsaved = inFlower.filter((b) => {
    const row = rows.get(b.id);
    if (!row || row.isSaving || row.done) return false;
    return row.error || row.warning || (row.weight.trim() && b.id !== activeId);
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Harvest date</span>
          <input
            type="date"
            required
            max={today || undefined}
            value={day}
            onChange={(e) => changeDate(e.target.value)}
            className={`${inputClass} self-start`}
          />
        </label>
        <div className="flex flex-col gap-1">
          <WeighedAsField value={weighedAs} onChange={rememberWeighedAs} />
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Weigh right after cutting, and the same way every time, so you can compare plants. Zero
            the scale with your tote or hanger on it.
          </p>
        </div>
        {listed.length > 0 && (
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Find a plant</span>
            <input
              ref={searchRef}
              type="search"
              autoComplete="off"
              placeholder="Strain, pheno or label"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={inputClass}
            />
          </label>
        )}
      </div>

      <div
        role="status"
        className="sticky top-0 z-10 -mx-6 max-h-40 overflow-y-auto border-b border-zinc-200 bg-white px-6 py-2 text-sm dark:border-zinc-800 dark:bg-black"
      >
        <p className="font-medium">
          {doneCount} harvested{" "}
          {!day || day === today ? "today" : `on ${formatDay(dateOf(day))}`},{" "}
          {inFlower.length - notLoaded.length} still in flower
        </p>
        {unsaved.length > 0 && (
          <p className="text-red-600">
            Not saved yet:{" "}
            {unsaved.slice(0, MAX_UNSAVED_NAMES).map((b, i) => (
              <span key={b.id}>
                {i > 0 && ", "}
                <a href={`#batch-${b.id}`} onClick={() => setSearch("")} className="underline">
                  {b.name}
                </a>
              </span>
            ))}
            {unsaved.length > MAX_UNSAVED_NAMES &&
              ` and ${unsaved.length - MAX_UNSAVED_NAMES} more`}
          </p>
        )}
        {notices.map((n) => (
          <p key={n.id} className="mt-1 text-amber-700 dark:text-amber-500">
            {n.text}{" "}
            <Link href={`/batches/${n.id}`} className="underline">
              Open batch
            </Link>{" "}
            <button
              type="button"
              onClick={() => setNotices((prev) => prev.filter((other) => other !== n))}
              className="underline"
            >
              Dismiss
            </button>
          </p>
        ))}
      </div>

      <div ref={listRef} className="flex flex-col gap-6">
        {listed.length === 0 && <p className="text-zinc-500">No batches in flower.</p>}
        {listed.length > 0 && groups.length === 0 && (
          <p className="text-zinc-500">Nothing in flower matches that.</p>
        )}
        {groups.map((g) => (
          <section key={g.id} className="flex flex-col gap-2">
            <h2 className="text-sm font-medium">{g.name}</h2>
            <ul className="flex flex-col gap-3">
              {g.batches.map((b) => {
                const row = rows.get(b.id) ?? EMPTY;
                return (
                  <HarvestRow
                    key={b.id}
                    batch={b}
                    row={row}
                    onType={(weight) => setRow(b.id, { weight })}
                    onSave={() => save(b, row)}
                    onFocus={() => setActiveId(b.id)}
                  />
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {done.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Harvested on {formatDay(done[0].occurredAt)}</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Wrong weight? Open the batch and pick &quot;Fix a mistake&quot;. To put the plants in the
            drying room, use &quot;Move several&quot; on the{" "}
            <Link href="/batches" className="underline">
              Batches page
            </Link>
            .
          </p>
          <ul className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            {done.map((h) => (
              <li key={h.id} className="py-2">
                <Link href={`/batches/${h.id}`} className="font-medium underline">
                  {h.name}
                </Link>{" "}
                <span className="text-zinc-500">{h.label}</span>
                <span className="block">
                  {wetWeightText(h) ?? "No weight"}
                  {h.isEstimated && <EstimatedTag />}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function HarvestRow({
  batch,
  row: { weight, isSaving = false, isSlow = false, error, warning, done },
  onType,
  onSave,
  onFocus,
}: {
  batch: FlowerBatch;
  row: Row;
  onType: (weight: string) => void;
  onSave: () => void;
  onFocus: () => void;
}) {
  return (
    <li
      id={`batch-${batch.id}`}
      className="scroll-mt-20 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
        className="flex flex-col gap-2"
      >
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-medium">{batch.name}</span>
          <span className="text-sm text-zinc-500">{batch.label}</span>
        </div>
        <div className="flex flex-wrap gap-x-2 text-sm text-zinc-600 dark:text-zinc-400">
          <StageDay
            stage="Flower"
            startedAt={batch.stageStartedAt}
            isEstimated={batch.isStageStartEstimated}
          />
          {batch.plantCount !== 1 && <span>· {batch.plantCount} plants, weighed together</span>}
        </div>
        {done ? (
          <p className="flex min-h-11 items-center text-green-700">{done.text}</p>
        ) : (
          <div className="flex items-center gap-2">
            <input
              data-batch={batch.id}
              aria-label={`Wet weight of ${batch.name} (${batch.label}) in grams`}
              inputMode="decimal"
              autoComplete="off"
              value={weight}
              // Not disabled, which could close the keyboard before the next field has the focus.
              readOnly={isSaving}
              onChange={(e) => onType(e.target.value)}
              onFocus={onFocus}
              className={`${inputClass} w-28`}
            />
            <span className="text-sm">g</span>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-11 flex-1 rounded bg-zinc-900 px-4 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {isSaving ? "Saving…" : warning ? "Log anyway" : "Save"}
            </button>
          </div>
        )}
        {isSaving && isSlow && (
          <p className="text-sm text-amber-700 dark:text-amber-500">
            Still waiting for an answer. Keep this page open and check your signal.
          </p>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        {warning && (
          <p className="text-sm text-amber-700 dark:text-amber-500">
            {warning} Check the date, or log it anyway.
          </p>
        )}
      </form>
    </li>
  );
}
