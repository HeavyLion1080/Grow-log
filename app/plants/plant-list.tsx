"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { orNoAnswer } from "@/app/save-form";
import { tapLinkClass } from "@/app/tap-size";
import { givePlantIds, placePlants, type PlantState } from "./actions";
import type { SeenPlant } from "./check-plants";
import { markText } from "./marks";
import { plantName, spotName, type BatchPlants, type Plant } from "./plants";

const buttonClass = "min-h-12 self-start rounded border border-zinc-300 px-3 py-1 text-sm disabled:opacity-50 dark:border-zinc-700";
const some = (n: number) => (n === 1 ? "1 plant" : `${n} plants`);

/** A batch's plants (T320): what stands out first, the rest folded, and what doesn't add up. */
export function PlantList({ batchId, plants, canChange }: { batchId: string; plants: BatchPlants; /** False once it's split up or archived. */ canChange: boolean }) {
  const { own, gone, unsorted, missing } = plants;
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const run = (save: () => Promise<PlantState>, isSafe = true) => startTransition(async () => setError((await orNoAnswer(save, isSafe)).error));
  const place = (picked: Plant[], isGone: boolean) => run(() => placePlants(picked.map(({ id, batchId, isGone }) => ({ id, batchId, isGone })), batchId, isGone));
  const marked = own.filter((p) => p.marks.length > 0);
  if (own.length + gone.length + unsorted.length === 0 && (missing <= 0 || !canChange)) return null;

  return (
    <section id="plants" className="flex scroll-mt-4 flex-col gap-3">
      <h2 className="text-lg font-medium">Plants</h2>
      {marked.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {marked.map((p) => (
            <li key={p.id}><PlantLink plant={p} />: {[...new Set(p.marks.map((m) => markText(m)))].join(", ")}{p.spot && `, ${spotName(p.spot)}`}</li>
          ))}
        </ul>
      )}
      {canChange && missing > 0 && unsorted.length > 0 && (
        <PickPlants
          key={`sort-${unsorted.length}`}
          title={`Which plants went here in the split? Pick ${missing}.`}
          from={unsorted}
          most={missing}
          button="They're in this batch"
          restButton={unsorted.length === missing ? "All of them" : "It doesn't matter which"}
          disabled={pending}
          onPick={(ids) => place(ids, false)}
        />
      )}
      {canChange && missing > 0 && unsorted.length === 0 && gone.length > 0 && (
        <PickPlants key={`back-${gone.length}`} title={`This batch has ${some(missing)} more than IDs. Did one of these come back?`} from={gone} most={missing} button="It's still here" disabled={pending} onPick={(ids) => place(ids, false)} />
      )}
      {canChange && missing > 0 && unsorted.length === 0 && (
        <button type="button" disabled={pending} onClick={() => run(() => givePlantIds(batchId, missing))} className={buttonClass}>
          {own.length === 0 ? `Give each plant an ID (${missing})` : `Give ${some(missing)} an ID`}
        </button>
      )}
      {canChange && missing < 0 && (
        <PickPlants
          key={`gone-${own.length}`}
          title={`${some(-missing)} ${missing === -1 ? "is" : "are"} gone. Which?`}
          from={own}
          most={-missing}
          button="Gone"
          restButton="It doesn't matter which"
          disabled={pending}
          onPick={(ids) => place(ids, true)}
        />
      )}
      {error && !pending && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {own.length === 1 && marked.length === 0 && <p className="text-sm"><PlantLink plant={own[0]} /></p>}
      {own.length > 1 && (
        <details>
          <summary className="cursor-pointer text-sm underline">All {own.length} plants</summary>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 text-sm sm:grid-cols-3">
            {own.map((p) => (
              <li key={p.id}><PlantLink plant={p} /></li>
            ))}
          </ul>
        </details>
      )}
      {own.length > 0 && (
        <p className="text-sm"><Link href={`/codes?batch=${batchId}`} className={tapLinkClass}>Codes to scan for {own.length === 1 ? "it" : "them"}</Link></p>
      )}
      {gone.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm underline">{some(gone.length)} gone</summary>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 text-sm sm:grid-cols-3">
            {gone.map((p) => (
              <li key={p.id}><PlantLink plant={p} /></li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Fixes where one plant is, on its own page: each button says what's true. */
export function PlacePlant({ plant, choices }: { plant: SeenPlant; choices: { text: string; batchId: string; isGone: boolean }[] }) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-3">
        {choices.map(({ text, batchId, isGone }) => (
          <button key={text} type="button" disabled={pending} className={buttonClass} onClick={() => startTransition(async () => setError((await orNoAnswer(() => placePlants([plant], batchId, isGone), true)).error))}>
            {text}
          </button>
        ))}
      </div>
      {error && !pending && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

const PlantLink = ({ plant }: { plant: Plant }) => (
  <Link href={`/plants/${plant.id}`} className={tapLinkClass}>{plantName(plant.code)}</Link>
);

/** Ticks for some plants. `restButton` fills up with ones nothing was said about, never with one that was marked. */
function PickPlants({ title, from, most, button, restButton, disabled, onPick }: {
  title: string; from: Plant[]; most: number; button: string; restButton?: string; disabled: boolean; onPick: (plants: Plant[]) => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const plain = from.filter((p) => p.marks.length === 0 && p.spot === undefined && !picked.includes(p.id));
  const ticked = from.filter((p) => picked.includes(p.id));
  const isAll = from.length <= most;
  const filled = isAll ? from : [...ticked, ...plain.slice(0, most - ticked.length)];
  return (
    <fieldset className="flex flex-col gap-2 rounded border border-amber-400 p-3 text-sm dark:border-amber-700">
      <legend className="px-1 font-medium">{title}</legend>
      <div className="grid max-h-72 grid-cols-2 gap-x-4 overflow-y-auto">
        {from.map((p) => (
          <label key={p.id} className="flex min-h-11 items-start gap-2 py-3">
            <input
              type="checkbox"
              checked={picked.includes(p.id)}
              disabled={disabled || (picked.length >= most && !picked.includes(p.id))}
              onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((id) => id !== p.id))}
            />
            <span>{plantName(p.code)}{p.marks.length > 0 && ` (${markText(p.marks.at(-1)!).replace(/ than the rest.*/, "").toLowerCase()})`}</span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={disabled || picked.length === 0} onClick={() => onPick(ticked)} className={buttonClass}>{button}{picked.length > 0 && ` (${picked.length})`}</button>
        {restButton && (isAll || filled.length === most) && <button type="button" disabled={disabled} onClick={() => onPick(filled)} className={buttonClass}>{restButton}</button>}
      </div>
    </fieldset>
  );
}
