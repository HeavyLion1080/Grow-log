"use client";

import { type FormEvent, type ReactNode, useState } from "react";
import { MAX_BREEDING_TEXT, TRAITS, type Trait, type Traits } from "../../db/breeding";
import { FormPick } from "../batches/form-pick";
import { TestDatabaseNote } from "../batches/test-database";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { inputClass } from "../rooms/table-fields";
import { Buttons, type SaveState, useSave } from "../save-form";
import { removeSeedLot, savePhenoTraits, saveSeedLot, updateCross, updatePollen } from "./actions";
import { CrossInputs, PollenInputs } from "./breeding-inputs";
import type { BreedingChoices } from "./breeding-provider";
import { type CrossFields, crossKey, lotKey, type Pollen, pollenKey, type SeedLot } from "./crosses";

const buttonClass = "min-h-12 self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";

/** A button that opens a small form, and closes it once it's saved. */
function OpenForm({ label, save, fields, children }: { label: string; save: (data: FormData) => Promise<SaveState>; fields: Record<string, string>; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className={buttonClass}>
        {label}
      </button>
    );
  }
  return (
    <OpenedForm label={label} save={save} fields={fields} onClose={() => setIsOpen(false)}>
      {children}
    </OpenedForm>
  );
}

function OpenedForm({ label, save, fields, onClose, children }: { label: string; save: (data: FormData) => Promise<SaveState>; fields: Record<string, string>; onClose: () => void; children: ReactNode }) {
  // As it was when the form opened, so a change on another device since isn't overwritten.
  const [opened] = useState(fields);
  const { error, pending, submit } = useSave(save, onClose);
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    for (const [name, value] of Object.entries(opened)) data.set(name, value);
    data.set("timeZone", deviceTimeZone());
    submit(data);
  };
  return (
    <form onSubmit={send} className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <p className="font-medium">{label}</p>
      {children}
      <TestDatabaseNote />
      <Buttons error={error} pending={pending} onClose={onClose} />
    </form>
  );
}

/** Changes the father's side of a cross. */
export function EditCross({ cross, choices }: { cross: CrossFields & { id: string }; choices: Pick<BreedingChoices, "phenoId" | "phenos" | "pollen"> }) {
  return (
    <OpenForm label="Change the father" save={updateCross} fields={{ crossId: cross.id, opened: crossKey(cross) }}>
      <CrossInputs choices={choices} cross={cross} />
    </OpenForm>
  );
}

export function EditPollen({ pollen }: { pollen: Pick<Pollen, "id" | "amount" | "unit" | "keptWhere" | "goneOn"> }) {
  const today = useToday();
  return (
    <OpenForm label="Change this pollen" save={updatePollen} fields={{ pollenId: pollen.id, opened: pollenKey(pollen) }}>
      <PollenInputs pollen={pollen} />
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Day the rest was thrown out or used up (optional)</span>
        <input name="goneOn" type="date" max={today || undefined} defaultValue={pollen.goneOn ?? ""} className={`${inputClass} self-start`} />
      </label>
    </OpenForm>
  );
}

function LotFields({ lot }: { lot?: SeedLot }) {
  const today = useToday();
  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">How many seeds</span>
        <input name="seedCount" type="text" inputMode="numeric" autoComplete="off" required placeholder="100" defaultValue={lot?.seedCount ?? ""} className={`${inputClass} w-28`} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{lot && !lot.crossId ? "Day you got them (optional)" : "Day you took them off or got them (optional)"}</span>
        <input name="gotOn" type="date" max={today || undefined} defaultValue={lot?.gotOn ?? ""} className={`${inputClass} self-start`} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Where they&apos;re kept (optional)</span>
        <input name="keptWhere" maxLength={MAX_BREEDING_TEXT} autoComplete="off" placeholder="Fridge, jar 2" defaultValue={lot?.keptWhere ?? ""} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Notes (optional)</span>
        <textarea name="notes" rows={2} maxLength={2000} defaultValue={lot?.notes ?? ""} className={inputClass} />
      </label>
    </>
  );
}

const Feminized = ({ value }: { value?: boolean | null }) => (
  <label className="flex flex-col gap-1">
    <span className="text-sm font-medium">Feminized?</span>
    <select name="isFeminized" defaultValue={value == null ? "" : value ? "yes" : "no"} className={`${inputClass} self-start`}>
      <option value="">Not known</option>
      <option value="yes">Feminized</option>
      <option value="no">Regular</option>
    </select>
  </label>
);

export type LotStrain = { id: string; name: string; breeder: string };

/** Adds the seeds of a cross, or bought ones without `cross` (T120). What they're called is a strain, since popping them makes phenos of it. */
export function AddSeeds({ cross, strains }: { cross?: { id: string; name: string; parents: string; isAutoflower: boolean }; strains: LotStrain[] }) {
  // Bought seeds are mostly of a strain that's on the list already.
  const [strainId, setStrainId] = useState(cross ? "new" : "");
  return (
    <OpenForm label={cross ? "Add the seeds" : "Add bought seeds"} save={saveSeedLot} fields={{ crossId: cross?.id ?? "" }}>
      <FormPick
        label="What are they called?"
        name="strainId"
        placeholder="Pick a strain"
        value={strainId}
        choices={[{ value: "new", label: "A new strain" }, ...strains.map((s) => ({ value: s.id, label: `${s.name} (${s.breeder})` }))]}
        onPick={setStrainId}
      />
      {strainId === "new" && (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">New strain name</span>
            <input name="strainName" required autoComplete="off" defaultValue={cross?.name} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Breeder</span>
            <input name="breeder" required autoComplete="off" defaultValue={cross ? "Own cross" : ""} className={inputClass} />
          </label>
          <input type="hidden" name="cross" value={cross?.parents ?? ""} />
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="isAutoflower" defaultChecked={cross?.isAutoflower} />
            Autoflower
          </label>
        </>
      )}
      <LotFields />
      {!cross && <Feminized />}
    </OpenForm>
  );
}

export function EditSeeds({ lot }: { lot: SeedLot }) {
  return (
    <OpenForm label="Change these seeds" save={saveSeedLot} fields={{ lotId: lot.id, opened: lotKey(lot) }}>
      <LotFields lot={lot} />
      {!lot.crossId && <Feminized value={lot.isFeminized} />}
    </OpenForm>
  );
}

/** Only for seeds nothing was popped from. */
export function RemoveSeeds({ lotId }: { lotId: string }) {
  return (
    <OpenForm label="Remove these seeds" save={removeSeedLot} fields={{ lotId }}>
      <p className="text-sm">Only for seeds that were added by mistake. Save takes them off the list.</p>
    </OpenForm>
  );
}

/** What a breeder wants to know about a pheno that isn't logged anywhere else (T121). */
export function EditTraits({ phenoId, traits }: { phenoId: string; traits: Traits }) {
  const isEmpty = Object.keys(traits).length === 0;
  return (
    <OpenForm label={isEmpty ? "Add traits" : "Change traits"} save={savePhenoTraits} fields={{ phenoId, opened: JSON.stringify(traits) }}>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">All optional. Yield, stretch, frost, terps and the rest come from what you log, so they aren&apos;t asked here.</p>
      {(Object.keys(TRAITS) as Trait[]).map((trait) => (
        <label key={trait} className="flex flex-col gap-1">
          <span className="text-sm font-medium">{TRAITS[trait].name}</span>
          <select name={trait} defaultValue={traits[trait] ?? ""} className={`${inputClass} self-start`}>
            <option value="">Not said</option>
            {Object.entries(TRAITS[trait].choices).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Bud color</span>
        <input name="color" maxLength={MAX_BREEDING_TEXT} autoComplete="off" placeholder="Purple" defaultValue={traits.color ?? ""} className={inputClass} />
      </label>
      <div className="flex gap-3">
        {(["thc", "cbd"] as const).map((name) => (
          <label key={name} className="flex flex-col gap-1">
            <span className="text-sm font-medium">{name.toUpperCase()}, %</span>
            <input name={name} type="text" inputMode="decimal" autoComplete="off" defaultValue={traits[name] ?? ""} className={`${inputClass} w-28`} />
          </label>
        ))}
      </div>
    </OpenForm>
  );
}
