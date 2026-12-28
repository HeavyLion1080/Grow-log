"use client";

import { MAX_TAG } from "../phenos/pheno-details";
import { startTransition, useEffect, useRef, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { MAX_PHENOS_PER_ADD } from "../strains/pheno-range";
import { popSeeds, type PopSeedsState } from "./actions";
import type { RoomOption } from "./batch-form";
import { HuntPick, type HuntOption } from "../hunts/hunt-pick";
import { ExistingFields } from "./existing-fields";
import { popNumbers, popPreview, type PhenoNumbering } from "./pop-numbers";
import { FormPick, strainChoices } from "./form-pick";
import { pollenAhead } from "./pollen";
import { PollenAheadNote } from "./pollen-ahead";
import { spreadZones } from "./spread-zones";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { ZonePick } from "./zone-pick";
import { useZoneUse } from "./zone-use-provider";

export type PopStrainOption = {
  id: string;
  name: string;
  breeder: string;
  nicknames: string[];
  isAutoflower: boolean;
  /** Where its pops go on, and the numbers they skip (T206). */
  numbering: PhenoNumbering;
  /** Seeds of it that are left (T120). */
  lots?: { id: string; name: string; isFeminized: boolean }[];
};

const SEED_STAGES = ["Seedling", "Veg", "Flower"] as const;
const initialState: PopSeedsState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * Without `onClose`, the form stays open for the next pop (T13d). `startsGrowing` starts it on
 * "Already growing". `asked` is the strain a `?pop=` link asks for (T180).
 */
export function PopSeedsForm({
  strains,
  rooms,
  asked,
  startsGrowing = false,
  hunts,
  onClose,
}: {
  strains: PopStrainOption[];
  rooms: RoomOption[];
  /** A new `n` for each link read. */
  asked?: { n: number; strainId: string };
  startsGrowing?: boolean;
  /** The hunts they can go in (T305). Left out while setting up. */
  hunts?: HuntOption[];
  onClose?: (added?: string) => void;
}) {
  const [strainId, setStrainId] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [count, setCount] = useState("");
  const [isSpread, setIsSpread] = useState(false);
  const [pickedLot, setPickedLot] = useState("");
  const [isFeminized, setIsFeminized] = useState(false);
  const [isExisting, setIsExisting] = useState(startsGrowing);
  const [stage, setStage] = useState("");
  const use = useZoneUse() ?? {};
  // Goes up after each save, so the stage and dates start over too: they keep their own picks.
  const [savedCount, setSavedCount] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const [pickedDate, setPickedDate] = useState<string>();
  // The strain the hunt's question was about, so it goes away with another one.
  const [sentStrain, setSentStrain] = useState("");
  const today = useToday();

  const [state, save, pending] = useSaveAction(
    async (_prev: PopSeedsState, formData: FormData) => {
      const result = await popSeeds(formData);
      if (result.added && onClose) onClose(result.added);
      else if (result.added) {
        formRef.current?.reset();
        setStrainId("");
        setZoneId("");
        setCount("");
        setIsSpread(false);
        setPickedLot("");
        setIsFeminized(false);
        setIsExisting(startsGrowing);
        setStage("");
        setPickedDate(undefined);
        setSavedCount((n) => n + 1);
      }
      return result;
    },
    initialState,
    (s) => s.added !== undefined,
  );

  // Filled in after it's drawn, so the form doesn't count it as how it started (typed-forms.ts).
  // Once for each link: effects run again each time Next shows the page again.
  const filled = useRef(0);
  useEffect(() => {
    if (!asked || asked.n === filled.current) return;
    filled.current = asked.n;
    queueMicrotask(() => setStrainId(asked.strainId));
  }, [asked]);

  const strain = strains.find((s) => s.id === strainId);
  // One of another strain goes away with it.
  const lotId = strain?.lots?.some((l) => l.id === pickedLot) ? pickedLot : "";
  const pickLot = (id: string) => {
    setPickedLot(id);
    if (id) setIsFeminized(strain?.lots?.find((l) => l.id === id)?.isFeminized ?? false);
  };
  const strainQuestion = sentStrain === strainId ? state.strainQuestion : undefined;
  // One plant in each zone, from the picked one on (T234).
  const spread = isSpread && zoneId && Number(count) > 1 ? spreadZones(rooms, use, zoneId, Number(count)) : undefined;
  const isTooFew = spread !== undefined && spread.length < Number(count);
  const numbers = strain && count ? popNumbers(strain.numbering, Number(count)) : undefined;

  return (
    <form
      ref={formRef}
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        formData.set("timeZone", deviceTimeZone());
        if (spread) {
          formData.delete("zoneId");
          for (const z of spread) formData.append("zoneId", z.id);
        }
        if (Array.isArray(numbers)) formData.set("numbers", numbers.join(","));
        setSentStrain(strainId);
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <h2 tabIndex={-1} className="font-medium">{startsGrowing ? "Plants from seed" : "Pop seeds"}</h2>

      <FormPick
        label="Strain"
        name="strainId"
        placeholder="Pick a strain"
        value={strainId}
        choices={strainChoices(strains)}
        onPick={setStrainId}
      />

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{startsGrowing ? "Number of plants" : "Number of seeds"}</span>
        <input
          name="count"
          type="number"
          min={1}
          max={MAX_PHENOS_PER_ADD}
          step={1}
          required
          value={count}
          onChange={(e) => setCount(e.target.value)}
          placeholder="30"
          className={`${inputClass} w-28`}
        />
      </label>

      {strain?.lots && strain.lots.length > 0 && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">From which seeds?</span>
          <select key={strainId} name="seedLotId" value={lotId} onChange={(e) => pickLot(e.target.value)} className={inputClass}>
            <option value="">Not one of these</option>
            {strain.lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <span className="text-xs text-zinc-500">Picks up who its parents are, and counts what&apos;s left.</span>
        </label>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isFeminized" checked={isFeminized} onChange={(e) => setIsFeminized(e.target.checked)} />
        <span>
          Feminized seeds: mark them all female. You can change one later if it turns out male.
        </span>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Pack or hunt (optional)</span>
        <input name="tag" maxLength={MAX_TAG} autoComplete="off" placeholder="Pack 2" className={inputClass} />
        <span className="text-xs text-zinc-500">Shows next to each new pheno&apos;s number.</span>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Label for every batch</span>
        <input name="label" required placeholder="Dec seeds" className={inputClass} />
      </label>

      <ZonePick label={isSpread ? "First zone" : "Zone"} name="zoneId" rooms={rooms} value={zoneId} onPick={setZoneId} />
      {Number(count) > 1 && (
        <div className="flex flex-col gap-1">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isSpread} onChange={(e) => setIsSpread(e.target.checked)} />
            Spread them out, one in each zone
          </label>
          {spread && (
            <p role="status" className={`text-sm ${isTooFew ? "text-red-600" : "text-zinc-600 dark:text-zinc-400"}`}>
              {isTooFew
                ? `Only ${spread.length} free from there on this table. Pick an earlier zone, or fewer.`
                : `In order: ${spread.map((z) => z.label).join(", ")}. Zones in use are skipped.`}
            </p>
          )}
        </div>
      )}
      <div role="status" className="empty:-mt-4">
        {/* Not sexed yet, so only what's in flower counts, as something that can be seeded (T298). */}
        <PollenAheadNote
          found={
            isExisting && stage === "Flower"
              ? pollenAhead(use, rooms, zoneId, [{ id: "new", strainName: strain?.name ?? "", phenoNumber: 0, label: "", canBeSeeded: true }])
              : undefined
          }
        />
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isExisting}
          onChange={(e) => {
            setIsExisting(e.target.checked);
            // Its stage starts over too.
            setStage("");
          }}
        />
        Already growing
      </label>

      {isExisting ? (
        <ExistingFields
          key={savedCount}
          stages={SEED_STAGES}
          origin="seed"
          isAutoflower={strain?.isAutoflower ?? false}
          onStageChange={setStage}
        />
      ) : (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Date sown</span>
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
      )}

      {hunts && <HuntPick key={`hunt ${savedCount}`} hunts={hunts} onChange={() => setSentStrain("")} />}

      {strain && numbers && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {typeof numbers === "string" ? numbers : popPreview(numbers, strain.numbering)}
        </p>
      )}
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.added && !pending && <p className="text-sm text-green-700">{state.added}</p>}
      {strainQuestion && !pending && (
        <p role="alert" className="text-sm text-amber-700 dark:text-amber-500">
          {strainQuestion}
        </p>
      )}

      <TestDatabaseNote />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || isTooFew}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : startsGrowing ? "Add plants" : "Pop seeds"}
        </button>
        {strainQuestion && !pending && (
          <button
            type="submit"
            name="acceptedStrains"
            value={strainQuestion}
            className="rounded border px-3 py-2 text-sm"
          >
            Add to this hunt anyway
          </button>
        )}
        {onClose && (
          <button type="button" onClick={() => onClose()} disabled={pending} className="px-4 py-2">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
