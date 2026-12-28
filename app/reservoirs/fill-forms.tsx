"use client";

import Link from "next/link";
import { useState } from "react";
import type { FillKind } from "@/db/recipe-units";
import { dayIn } from "../batches/event-time";
import { formatCalendarDay, formatDayTime } from "../batches/format-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { amountText, perGallonText, type Recipe } from "../recipes/recipes";
import { MomentFields, pickedMoment, WaterFields } from "../rooms/moment-fields";
import { RemoveButton } from "../rooms/remove-button";
import { inputClass } from "../rooms/table-fields";
import { Buttons, useSave } from "../save-form";
import { tapLinkClass } from "../tap-size";
import { measureFill, removeFill, saveFill } from "./fill-actions";
import { adjustedText, agoText, type Fill, lastFill, mixText } from "./fills";
import { LatestWater } from "./reservoir-forms";
import { type WaterReading, waterText } from "./reservoirs";

type Recipes = Recipe[];
const nameOf = (recipes: Recipes, id: string | null) => recipes.find((r) => r.id === id)?.name;

/**
 * When a reservoir was last filled new, with what, and the top-ups since. On its page, and under
 * each table it feeds on a room's Plants page. "No fills logged yet" if there are none.
 */
export function LastFill({ fills, recipes }: { fills: Fill[]; recipes: Recipes }) {
  // Days follow the device, which the server doesn't know.
  const today = useToday();
  if (!today) return null;
  const { fill, topUps } = lastFill(fills);
  if (!fill && topUps.length === 0) return <>No fills logged yet.</>;
  const when = (f: Fill) => {
    const day = dayIn(deviceTimeZone(), f.filledAt);
    return `${formatCalendarDay(day)} (${agoText(day, today)})`;
  };
  const what = fill && [mixText(fill, nameOf(recipes, fill.recipeId)), fill.water && waterText(fill.water)].filter(Boolean).join(" · ");
  return (
    <>
      {fill && `Filled ${when(fill)}${what ? ` · ${what}` : ""}`}
      {topUps.length > 0 && (
        <span className="block">
          {fill
            ? `Topped up ${topUps.length === 1 ? "once" : `${topUps.length} times`} since, last ${when(topUps[0])}`
            : `Topped up ${when(topUps[0])}. No full fill logged yet.`}
        </span>
      )}
    </>
  );
}

type FormProps = { reservoirId: string; capacity: number | null; recipes: Recipes };

export function LogFill(props: FormProps) {
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) return <FillForm {...props} onClose={() => setIsOpen(false)} />;
  return (
    <button
      type="button"
      onClick={() => setIsOpen(true)}
      className="self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
    >
      Log a fill
    </button>
  );
}

const newIds = () => ({ id: crypto.randomUUID(), readingId: crypto.randomUUID() });

function FillForm({ reservoirId, capacity, recipes, onClose }: FormProps & { onClose: () => void }) {
  const [now] = useState(() => new Date());
  // Kept until it saves. Something changed after an error gets new ones, so it's never taken as saved.
  const [ids, setIds] = useState(newIds);
  const [kind, setKind] = useState<FillKind>("fill");
  // Starts at the reservoir's size, but a top-up is only what was added.
  const [gallons, setGallons] = useState(capacity === null ? "" : String(capacity));
  const [recipeId, setRecipeId] = useState("");
  const [timeError, setTimeError] = useState<string>();
  const { error, pending, submit } = useSave(saveFill, onClose);
  const recipe = recipes.find((r) => r.id === recipeId);
  const amount = Number(gallons.trim().replace(",", "."));
  const pick = (next: FillKind) => {
    setKind(next);
    // Only a size filled in by the form is swapped, never a number that was typed.
    const size = capacity === null ? "" : String(capacity);
    if (next === "top_up" && gallons === size) setGallons("");
    if (next === "fill" && gallons === "") setGallons(size);
  };

  return (
    <form
      onChange={() => {
        if (error) setIds(newIds());
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const at = pickedMoment(data, now);
        setTimeError(at ? undefined : "Pick a valid date and time.");
        if (!at) return;
        data.set("takenAt", at.toISOString());
        data.set("reservoirId", reservoirId);
        data.set("id", ids.id);
        data.set("readingId", ids.readingId);
        submit(data);
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <fieldset className="flex flex-col">
        <legend className="text-sm font-medium">What did you do?</legend>
        {(
          [
            ["fill", "Emptied it and filled it new"],
            ["top_up", "Topped it up"],
          ] as const
        ).map(([value, text]) => (
          <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => pick(value)} />
            {text}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Recipe</span>
        <select name="recipeId" value={recipeId} onChange={(e) => setRecipeId(e.target.value)} className={inputClass}>
          <option value="">None, e.g. plain water</option>
          {recipes
            .filter((r) => !r.isHidden || r.id === recipeId)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.isHidden && " (older version)"}
              </option>
            ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{kind === "fill" ? "Gallons" : "Gallons added"} (optional)</span>
        <input
          name="gallons"
          inputMode="decimal"
          autoComplete="off"
          value={gallons}
          onChange={(e) => setGallons(e.target.value)}
          className={`${inputClass} w-32`}
        />
      </label>
      {recipe && (
        <div className="flex flex-col gap-1 rounded border border-zinc-300 p-3 text-sm dark:border-zinc-700">
          <p className="font-medium">
            {amount > 0 ? `Mix for ${amount.toLocaleString("en-US")} ${amount === 1 ? "gallon" : "gallons"}` : "Type the gallons to see how much to mix"}
          </p>
          <ol className="flex flex-col gap-1">
            {recipe.products.map((p, i) => (
              <li key={i}>
                {p.product}:{" "}
                {amount > 0 ? (
                  <>
                    <span className="font-medium">{amountText(p, amount)}</span>{" "}
                    <span className="text-zinc-500">({perGallonText(p)})</span>
                  </>
                ) : (
                  perGallonText(p)
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">In the tank after mixing (optional)</legend>
        <WaterFields />
        <AdjusterFields />
      </fieldset>
      <MomentFields now={now} />
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Notes (optional)</span>
        <textarea name="notes" rows={2} className={inputClass} />
      </label>
      <Buttons error={timeError ?? error} pending={pending} onClose={onClose} />
    </form>
  );
}

function AdjusterFields() {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-sm">
        pH up or down added, ml
        <input name="phMl" inputMode="decimal" autoComplete="off" className={`${inputClass} w-24`} />
      </label>
      <select name="phAdjuster" aria-label="pH up or down" defaultValue="down" className={inputClass}>
        <option value="down">pH down</option>
        <option value="up">pH up</option>
      </select>
    </div>
  );
}

/** For who lets it mix for an hour before measuring (T282). Only what the fill doesn't have yet. */
function MeasureFill({ fill }: { fill: Fill }) {
  const [now, setNow] = useState<Date>();
  const [readingId, setReadingId] = useState(() => crypto.randomUUID());
  const [timeError, setTimeError] = useState<string>();
  const { error, pending, submit } = useSave(measureFill, () => setNow(undefined));
  if (!now) {
    return (
      <button type="button" onClick={() => setNow(new Date())} className="self-start underline">
        {fill.water ? "Add pH up or down" : fill.phAdjuster ? "Add EC and pH" : "Add EC, pH or pH down"}
      </button>
    );
  }
  return (
    <form
      onChange={() => {
        if (error) setReadingId(crypto.randomUUID());
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const at = fill.water ? new Date() : pickedMoment(data, now);
        setTimeError(at ? undefined : "Pick a valid date and time.");
        if (!at) return;
        data.set("takenAt", at.toISOString());
        data.set("id", fill.id);
        data.set("readingId", readingId);
        submit(data);
      }}
      className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      {!fill.water && <WaterFields />}
      {!fill.phAdjuster && <AdjusterFields />}
      {!fill.water && <MomentFields now={now} />}
      <Buttons error={timeError ?? error} pending={pending} onClose={() => setNow(undefined)} />
    </form>
  );
}

/** A reservoir's fills, newest first, each with what was mixed and a Remove button. */
export function FillList({ fills, recipes }: { fills: Fill[]; recipes: Recipes }) {
  const today = useToday();
  if (!today) return null;
  return (
    <ul className="flex flex-col divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
      {fills.map((f) => {
        // As it was then: an edit adds a new version.
        const recipe = recipes.find((r) => r.id === f.recipeId);
        const what = mixText(f, recipe?.name);
        return (
          <li key={f.id} className="flex flex-col gap-1 py-2">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <span>
                <span className="font-medium">{f.kind === "fill" ? "Filled" : "Topped up"}</span>
                {what && ` · ${what}`}
                <br />
                {formatDayTime(f.filledAt)}
                {f.water && ` · ${waterText(f.water)}`}
                {f.phAdjuster && ` · ${adjustedText(f)}`}
              </span>
              <RemoveButton
                what="fill"
                confirmText={f.water ? "Its EC, pH and water temp go with it. Both are hidden, not deleted." : "It's hidden, not deleted, and can be logged again."}
                remove={() => {
                  const data = new FormData();
                  data.set("id", f.id);
                  return removeFill(data);
                }}
              />
            </div>
            {(!f.water || !f.phAdjuster) && <MeasureFill fill={f} />}
            {f.notes && <p className="whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">{f.notes}</p>}
            {recipe && (
              <details>
                <summary>What went in</summary>
                <ol className="flex flex-col gap-1 pb-2">
                  {recipe.products.map((p, i) => (
                    <li key={i}>
                      {p.product}: {f.gallons === null ? perGallonText(p) : `${amountText(p, f.gallons)} (${perGallonText(p)})`}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Under a table's name on a room's Plants page: what feeds it, its last fill, and its EC and pH if they were measured since. */
export function FedBy({
  reservoir,
  fills,
  recipes,
  reading,
  withEc,
}: {
  reservoir: { id: string; name: string };
  fills: Fill[];
  recipes: Recipes;
  /** The reservoir's newest reading, and its newest with an EC (`LatestWater`). */
  reading?: WaterReading;
  withEc?: WaterReading;
}) {
  return (
    <div className="text-sm text-zinc-600 dark:text-zinc-400">
      <Link href={`/reservoirs/${reservoir.id}`} className={tapLinkClass}>
        {reservoir.name}
      </Link>
      <p>
        <LastFill fills={fills} recipes={recipes} />
      </p>
      {reading && reading.id !== lastFill(fills).fill?.water?.readingId && <LatestWater reading={reading} withEc={withEc} />}
    </div>
  );
}
