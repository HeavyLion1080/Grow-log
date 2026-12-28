"use client";

import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import { dayIn } from "../batches/event-time";
import { deviceTimeZone } from "../batches/use-today";
import { orNoAnswer } from "../save-form";
import { choosePlant, splitOffPlant } from "./actions";
import { plantName } from "./plants";
import type { PlantChoice, TaggedPlant } from "./tagged-data";

type TaggedBatch = { id: string; label: string; plantCount: number; isHarvested: boolean; tagged: TaggedPlant[] };
const Tagged = createContext<ReadonlyMap<string, TaggedBatch>>(new Map());

/** The batches with plants that are different from the rest, for every harvest form under it (T114). */
export function TaggedProvider({ batches, children }: { batches: TaggedBatch[]; children: ReactNode }) {
  return <Tagged value={new Map(batches.map((b) => [b.id, b]))}>{children}</Tagged>;
}

const buttonClass = "rounded border border-zinc-300 px-3 py-1 text-sm text-foreground disabled:opacity-50 dark:border-zinc-700";
const CHOICE_TEXT: Record<PlantChoice, string> = { count: "counted with the rest", leave_out: "left out of the averages" };

/**
 * Asks what a harvest does with each plant that's different (T114). It never blocks the harvest: a plant
 * nobody answered for counts like the rest, and the batch's page keeps asking. Each answer saves by itself.
 * `openOnly` leaves out the ones answered already.
 */
export function TaggedQuestion({ batchIds, day, openOnly = false }: { batchIds: string[]; /** The form's harvest day, or today. */ day?: string; openOnly?: boolean }) {
  const found = useContext(Tagged);
  const batches = batchIds.flatMap((id) => {
    const batch = found.get(id);
    const plants = batch?.tagged.filter((p) => !openOnly || !p.choice) ?? [];
    // One plant alone has no rest to differ from.
    return batch && batch.plantCount > 1 && plants.length > 0 ? [{ ...batch, plants }] : [];
  });
  if (batches.length === 0) return null;
  return (
    <div
      // It sits in a harvest form, where a change can start a question over and Enter would harvest.
      onChange={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
      className="flex flex-col gap-3 rounded border border-amber-600 p-3 text-sm"
    >
      <p className="font-medium">Some plants are different from the rest. How should their weight count?</p>
      {batches.map((b) => (
        <ul key={b.id} className="flex flex-col gap-3">
          {b.plants.map((p) => (
            <OnePlant key={p.id} plant={p} batch={b} day={day} isNamed={batchIds.length > 1} />
          ))}
        </ul>
      ))}
    </div>
  );
}

function OnePlant({ plant, batch, day, isNamed }: { plant: TaggedPlant; batch: TaggedBatch; day?: string; isNamed: boolean }) {
  const [isChanging, setIsChanging] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const name = plantName(plant.code);
  const about = (
    <p>
      <span className="font-medium">{name}</span>
      {isNamed && ` in ${batch.label}`}: {plant.text}
    </p>
  );
  if (plant.choice && !isChanging) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {about}
          <p>It&apos;s {CHOICE_TEXT[plant.choice]}.</p>
        </div>
        <button type="button" aria-label={`Change ${name}`} onClick={() => setIsChanging(true)} className={buttonClass}>
          Change
        </button>
      </li>
    );
  }
  const run = (save: () => Promise<{ error?: string; ok?: boolean }>, isSafe: boolean) =>
    startTransition(async () => {
      const result = await orNoAnswer(save, isSafe);
      setError(result.error);
      if (!result.error) setIsChanging(false);
    });
  const choose = (choice: PlantChoice) => run(() => choosePlant(plant.id, batch.id, choice, notes), true);
  return (
    <li className="flex flex-col gap-2">
      {about}
      <label className="flex flex-col gap-1">
        What do you think caused it? (optional)
        <input
          value={notes}
          maxLength={500}
          onChange={(e) => setNotes(e.target.value)}
          className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>
      {isAsking ? (
        <div className="flex flex-col gap-2">
          <p>
            {batch.label} is split in two: one batch with {name}, one with the other {batch.plantCount - 1}. Both stay in this zone. Then harvest each.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={pending} onClick={() => run(() => splitOffPlant(plant.id, batch.id, day ?? dayIn(deviceTimeZone(), new Date()), deviceTimeZone(), notes), false)} className={buttonClass}>
              {pending ? "Splitting…" : "Yes, split it off"}
            </button>
            <button type="button" disabled={pending} onClick={() => setIsAsking(false)} className={buttonClass}>
              No
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button type="button" aria-label={`Count ${name}`} disabled={pending} onClick={() => choose("count")} className={buttonClass}>
            Count it
          </button>
          <button type="button" aria-label={`Leave out ${name}`} disabled={pending} onClick={() => choose("leave_out")} className={buttonClass}>
            Leave it out
          </button>
          {!batch.isHarvested && (
            <button type="button" aria-label={`Own batch for ${name}`} disabled={pending} onClick={() => setIsAsking(true)} className={buttonClass}>
              Its own batch
            </button>
          )}
        </div>
      )}
      <p className="text-xs">{batch.isHarvested
          ? "Only leave it out if its weight isn't in the batch's weight. If it is, take it off first with Fix a mistake, Wrong weight."
          : "Left out: weigh it apart from the rest and put its weight in the notes. The average per plant is then without it. To keep its weight as a number, give it its own batch."}</p>
      {error && !pending && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
    </li>
  );
}
