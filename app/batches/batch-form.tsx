"use client";

import type { Decision } from "@/db/pheno-decisions";
import type { PhenoSex } from "@/db/pheno-sex";
import { startTransition, useEffect, useRef, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { ORIGIN_LABELS, ORIGINS, type Origin } from "@/db/origins";
import type { RoomType } from "@/db/room-types";
import { createBatch, type CreateBatchState } from "./actions";
import { HuntPick, type HuntOption } from "../hunts/hunt-pick";
import { ExistingFields } from "./existing-fields";
import { CURRENT_STAGES, originOfStage, type CurrentStage } from "./existing-steps";
import { FormPick, phenoChoices, strainChoices } from "./form-pick";
import { pollenAhead, pollenMarks } from "./pollen";
import { PollenAheadNote } from "./pollen-ahead";
import { MaleNote } from "./sex-tags";
import { useZoneUse } from "./zone-use-provider";
import { CutFromPick } from "./cut-from-pick";
import { MAX_PLANT_COUNT } from "./limits";
import { onlyMother, type MotherOption } from "./mothers";
import { sameDayCuts, type Cut } from "./same-day-cuts";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { ZonePick } from "./zone-pick";

export type StrainOption = {
  id: string;
  name: string;
  breeder: string;
  nicknames: string[];
  isAutoflower: boolean;
  phenos: { id: string; number: number; status: Decision; isOutsideCut: boolean; sex: PhenoSex | null }[];
};
export type ZoneOption = {
  id: string;
  label: string;
  /** Its spot in the grid, e.g. A1, if the grower gave it another label (T64). */
  spot?: string;
  /** Set if it, its table or its room is hidden (T65, T68): named everywhere, but in no picker. */
  isHidden?: true;
};
export type RoomOption = {
  id: string;
  name: string;
  /** What the room is used for (T56). Only a label: Home's room view shows it (T169). */
  type?: RoomType;
  tables: { id: string; name: string; /** Its size, if it has one (T128). */ sqFt?: number; zones: ZoneOption[] }[];
};

const initialState: CreateBatchState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * Adds a new batch, or one that's already growing (T278), where `startsGrowing` starts it. Without `onClose`, the form stays
 * open for the next one (T13d), and the zone picker on its table.
 */
export function BatchForm({
  strains,
  rooms,
  startsGrowing = false,
  onClose,
  asked,
  cuts = [],
  mothers,
  hunts,
}: {
  strains: StrainOption[];
  rooms: RoomOption[];
  startsGrowing?: boolean;
  onClose?: (added: boolean) => void;
  /** What a `?cut=` link asks for (T215). A new `n` for each link read. */
  asked?: { n: number; strainId: string; phenoId: string };
  /** Current clone batches, for the line about ones cut the same day (T181). */
  cuts?: Cut[];
  /** What clones can have been cut from (T63). */
  mothers: MotherOption[];
  /** The hunts it can go in (T305). Left out while setting up. */
  hunts?: HuntOption[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [strainId, setStrainId] = useState("");
  const [origin, setOrigin] = useState<Origin>();
  const [pickedDate, setPickedDate] = useState<string>();
  const [phenoId, setPhenoId] = useState("");
  const [zoneId, setZoneId] = useState("");
  // What the clones were cut from, once the grower picked something for this pheno (T63).
  const [pickedMother, setPickedMother] = useState<{ phenoId: string; id: string }>();
  const [isExisting, setIsExisting] = useState(startsGrowing);
  // "Save and add another" was pressed (T232). A question asked in between keeps it.
  const isAnother = useRef(false);
  const [startedHunt, setStartedHunt] = useState<string>();
  // Only for an existing batch.
  const [stage, setStage] = useState<CurrentStage>();
  // Goes up after each save, so its stage and dates start over too: they keep their own picks.
  const [savedCount, setSavedCount] = useState(0);
  // What the last save was for, so a duplicate question goes away once the pheno, zone or day
  // (T181), or an existing batch's stage (T183), changes. The server asks again for the new ones.
  const [sentFor, setSentFor] = useState("");
  // A duplicate that was said yes to stays that while the hunt asks its own question.
  const accepted = useRef({ sentFor: "", warning: "" });
  const today = useToday();

  const [state, save, pending] = useSaveAction(
    async (_prev: CreateBatchState, formData: FormData) => {
      const result = await createBatch(formData);
      // The next batch is asked about again.
      if (result.ok) accepted.current = { sentFor: "", warning: "" };
      if (result.ok && isAnother.current) {
        // The next one is the same but for its label, count, zone and maybe its pheno.
        isAnother.current = false;
        for (const name of ["label", "plantCount"]) {
          const box = formRef.current?.elements.namedItem(name);
          if (box instanceof HTMLInputElement) box.value = "";
        }
        const mother = formRef.current?.elements.namedItem("isMother");
        if (mother instanceof HTMLInputElement) mother.checked = false;
        setZoneId("");
        const hunt = formData.get("huntName");
        if (hunt) setStartedHunt(String(hunt).trim());
        const label = formRef.current?.elements.namedItem("label");
        if (label instanceof HTMLInputElement) label.focus();
      } else if (result.ok && onClose) {
        onClose(true);
      } else if (result.ok) {
        formRef.current?.reset();
        setStrainId("");
        setOrigin(undefined);
        setPickedDate(undefined);
        setPhenoId("");
        setZoneId("");
        setPickedMother(undefined);
        setStage(undefined);
        setIsExisting(startsGrowing);
        setSavedCount((n) => n + 1);
      }
      return result;
    },
    initialState,
    (s) => s.ok === true,
  );

  // "Log its clones" after adding a cut (T215). Only fills in these three, so what was already typed
  // stays. Never as the form's first state: Clone would count as how the page drew it, and the
  // emptied form as typed in (typed-forms.ts). "Batch added." from an earlier save would look like
  // the clones were saved already. Once for each link: effects run again each time Next shows the
  // page again.
  const [isFromLink, setIsFromLink] = useState(false);
  const filled = useRef(0);
  useEffect(() => {
    if (!asked || asked.n === filled.current) return;
    filled.current = asked.n;
    queueMicrotask(() => {
      setStrainId(asked.strainId);
      setPhenoId(asked.phenoId);
      setOrigin("clone");
      setIsExisting(false);
      setStage(undefined);
      setIsFromLink(true);
    });
  }, [asked]);

  const strain = strains.find((s) => s.id === strainId);
  const phenos = strain?.phenos ?? [];
  const day = pickedDate ?? today;
  const pheno = phenos.find((p) => p.id === phenoId);
  const use = useZoneUse() ?? {};
  // A male going in with flowering plants, or one already in flower going in with a male (T296).
  const added = pheno && strain
    ? [{ id: "new", strainName: strain.name, phenoNumber: pheno.number, label: "", ...pollenMarks({ sex: pheno.sex, stage: isExisting ? stage || undefined : undefined, plantCount: 1 }) }]
    : [];
  // A new clone batch only: Pop seeds makes new phenos, and an existing one is asked about by its
  // stage and zone when it's saved (T183).
  const cutThatDay =
    !isExisting && origin === "clone" && pheno && day
      ? sameDayCuts(cuts, pheno.id, day, deviceTimeZone())
      : [];
  // A new cut starts on the only mother there is. One that's been growing may be older than her.
  const isCut = (isExisting && stage ? (originOfStage(stage) ?? origin) : origin) === "clone";
  const motherId =
    pickedMother?.phenoId === phenoId ? pickedMother.id : isExisting ? "" : onlyMother(mothers, phenoId);
  const sendsFor = [phenoId, zoneId, day, origin, stage].join(" ");
  const warning = state.warning && sentFor === sendsFor ? state.warning : undefined;
  const strainQuestion = state.strainQuestion && sentFor === sendsFor ? state.strainQuestion : undefined;

  return (
    <form
      ref={formRef}
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        const pressed = formData.get("another");
        formData.delete("another");
        // Not from the buttons that answer a question.
        if (pressed) isAnother.current = pressed === "yes";
        formData.set("timeZone", deviceTimeZone());
        const yes = formData.get("acceptedWarning");
        if (yes) accepted.current = { sentFor: sendsFor, warning: String(yes) };
        else if (accepted.current.sentFor === sendsFor) formData.set("acceptedWarning", accepted.current.warning);
        setSentFor(sendsFor);
        setIsFromLink(false);
        startTransition(() => save(formData));
      }}
      className="flex scroll-mt-4 flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <h2 tabIndex={-1} className="font-medium">Add batch</h2>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isExisting}
          onChange={(e) => {
            setIsExisting(e.target.checked);
            // These start over with their fields.
            setStage(undefined);
            setOrigin(undefined);
          }}
        />
        Already growing
      </label>

      <FormPick
        label="Strain"
        placeholder="Pick a strain"
        value={strainId}
        choices={strainChoices(strains)}
        onPick={(picked) => {
          setStrainId(picked);
          // The pheno box starts over with the strain.
          setPhenoId("");
        }}
      />

      <FormPick
        // Starts over with the strain, so a half-typed number doesn't stay.
        key={strainId}
        label="Pheno"
        name="phenoId"
        placeholder={strainId ? "Pick a pheno" : "Pick a strain first"}
        value={phenoId}
        choices={phenoChoices(phenos)}
        disabled={!strainId}
        onPick={setPhenoId}
      />
      <MaleNote sex={pheno?.sex} />
      {pheno && strain && cutThatDay.length > 0 && (
        // A note, never a block: one pheno can run in several rooms (T181).
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {strain.name} #{pheno.number} already has{" "}
          {cutThatDay.length === 1 ? "a batch" : `${cutThatDay.length} batches`} (
          {cutThatDay.reduce((sum, c) => sum + c.plantCount, 0)} plants) cut that day
          {cutThatDay.some((c) => c.isEstimated) && ", by a guessed date"}:{" "}
          {cutThatDay.map((c) => `${c.label}${c.zoneName ? ` in ${c.zoneName}` : ""}`).join(", ")}.
        </p>
      )}

      {!isExisting && (
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Started from</legend>
          <div className="flex gap-4">
            {ORIGINS.map((o) => (
              <label key={o} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="origin"
                  value={o}
                  required
                  checked={origin === o}
                  onChange={() => setOrigin(o)}
                />
                {ORIGIN_LABELS[o]}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {isCut && phenoId && (
        <>
          <CutFromPick
            mothers={mothers}
            phenoId={phenoId}
            value={motherId}
            onPick={(id) => setPickedMother({ phenoId, id })}
          />
          <input type="hidden" name="motherBatchId" value={motherId} />
        </>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Label</span>
        <input name="label" required placeholder="Jan clones" className={inputClass} />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{isExisting ? "Plant count now" : "Plant count"}</span>
        <input
          name="plantCount"
          type="number"
          min={1}
          max={MAX_PLANT_COUNT}
          step={1}
          required
          placeholder="12"
          className={`${inputClass} w-28`}
        />
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isMother" />
        Mother
      </label>

      <ZonePick
        label={isExisting ? "Current zone" : "Starting zone"}
        name="zoneId"
        rooms={rooms}
        value={zoneId}
        onPick={setZoneId}
      />
      <div role="status" className="empty:-mt-4">
        <PollenAheadNote found={pollenAhead(use, rooms, zoneId, added)} />
      </div>

      {isExisting ? (
        <ExistingFields
          key={savedCount}
          stages={CURRENT_STAGES}
          isAutoflower={strain?.isAutoflower ?? false}
          onStageChange={setStage}
          onOriginChange={setOrigin}
        />
      ) : (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">
            {origin === "seed" ? "Date sown" : origin === "clone" ? "Date cloned" : "Date started"}
          </span>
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

      {hunts && <HuntPick key={`hunt ${savedCount}`} hunts={hunts} startedName={startedHunt} onChange={() => setSentFor("")} />}

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && !pending && !isFromLink && <p className="text-sm text-green-700">Batch added.</p>}
      {warning && !pending && (
        <p role="alert" className="text-sm text-amber-700 dark:text-amber-500">
          {warning}
        </p>
      )}
      {strainQuestion && !pending && (
        <p role="alert" className="text-sm text-amber-700 dark:text-amber-500">
          {strainQuestion}
        </p>
      )}

      <TestDatabaseNote />
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          name="another"
          value="no"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Adding…" : "Add batch"}
        </button>
        <button type="submit" name="another" value="yes" disabled={pending} className="rounded border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700">
          Add, then another like it
        </button>
        {/* After Add batch, so Enter in a field asks again instead of saying yes. Sent with the
            question, so the server only saves what was asked about. */}
        {warning && !pending && (
          <button
            type="submit"
            name="acceptedWarning"
            value={warning}
            className="rounded border px-3 py-2 text-sm"
          >
            Add it anyway
          </button>
        )}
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
          <button
            type="button"
            onClick={() => onClose(false)}
            disabled={pending}
            className="px-4 py-2"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
