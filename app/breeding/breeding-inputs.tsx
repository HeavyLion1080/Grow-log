"use client";

import { useState } from "react";
import { FATHER_KINDS, type FatherKind, MAX_BREEDING_TEXT, POLLEN_UNITS } from "../../db/breeding";
import { FormPick } from "../batches/form-pick";
import { formatDay } from "../batches/format-day";
import { inputClass } from "../rooms/table-fields";
import type { BreedingChoices } from "./breeding-provider";
import { type CrossFields, type Pollen, pollenAmount } from "./crosses";

/** Who the father of a cross is (T118). `cross` is the one being changed. Read in crosses.ts. */
export function CrossInputs({ choices, cross }: { choices: Pick<BreedingChoices, "phenoId" | "phenos" | "pollen">; cross?: CrossFields }) {
  const [kind, setKind] = useState<FatherKind | "">(cross?.fatherKind ?? "");
  const [father, setFather] = useState(cross?.fatherPhenoId ?? "");
  const [isWhole, setIsWhole] = useState(cross?.isWhole ?? true);
  // Used up since, but still the one this cross was made with.
  const pollen = choices.pollen.filter((p) => p.left > 0 || p.id === cross?.pollenId);
  const kinds = (Object.keys(FATHER_KINDS) as FatherKind[]).filter((k) => k !== "pollen" || pollen.length > 0);
  // Males first, since that's who it mostly is.
  const phenos = choices.phenos.toSorted((a, b) => Number(b.sex === "male") - Number(a.sex === "male"));
  const picked = phenos.find((p) => p.id === father);
  return (
    <>
      <fieldset className="flex flex-col">
        <legend className="text-sm font-medium">Where is the pollen from?</legend>
        {kinds.map((k) => (
          <label key={k} className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="fatherKind" value={k} required checked={kind === k} onChange={() => setKind(k)} />
            {FATHER_KINDS[k]}
          </label>
        ))}
      </fieldset>
      {kind === "pheno" && (
        <>
          <FormPick
            label="Father"
            name="fatherPhenoId"
            placeholder="Pick the father"
            value={father}
            choices={phenos.map((p) => ({ value: p.id, label: `${p.name}${p.sex ? ` (${p.sex})` : ""}${p.id === choices.phenoId ? ", itself" : ""}` }))}
            onPick={setFather}
          />
          {picked?.sex === "female" && <p className="text-sm text-zinc-600 dark:text-zinc-400">A female makes pollen when she&apos;s reversed or herms. Seeds from it are feminized.</p>}
        </>
      )}
      {kind === "pollen" && (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Which pollen?</span>
            <select name="pollenId" required defaultValue={cross?.pollenId ?? ""} className={inputClass}>
              <option value="">Pick the pollen</option>
              {pollen.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}, {formatDay(p.at)}: {pollenAmount(p.left, p.unit)} left{p.keptWhere ? `, ${p.keptWhere}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">How much did you use? In vials or grams, like it was saved (optional)</span>
            <input name="pollenUsed" type="text" inputMode="decimal" autoComplete="off" placeholder="0.5" defaultValue={cross?.pollenUsed ?? ""} className={`${inputClass} w-28`} />
          </label>
        </>
      )}
      {(kind === "typed" || kind === "several") && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">{kind === "typed" ? "What is the father?" : "Which males could it be? (optional)"}</span>
          <input name="fatherName" required={kind === "typed"} maxLength={MAX_BREEDING_TEXT} autoComplete="off" defaultValue={cross?.fatherName ?? ""} className={inputClass} />
        </label>
      )}
      {(kind === "typed" || kind === "unknown") && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">What kind of plant made the pollen?</span>
          <select name="pollenFrom" defaultValue={cross?.pollenFrom ?? ""} className={`${inputClass} self-start`}>
            <option value="">Not known</option>
            <option value="male">A male</option>
            <option value="female">A female that was reversed or hermed</option>
          </select>
        </label>
      )}
      <fieldset className="flex flex-col">
        <legend className="text-sm font-medium">How much of the plant?</legend>
        {(["whole", "part"] as const).map((c) => (
          <label key={c} className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="covers" value={c} checked={isWhole === (c === "whole")} onChange={() => setIsWhole(c === "whole")} />
            {c === "whole" ? "The whole plant" : "Only some branches"}
          </label>
        ))}
      </fieldset>
      <label className="flex min-h-11 items-start gap-2 py-3 text-sm">
        <input key={String(isWhole)} type="checkbox" name="countsInAverages" defaultChecked={cross && cross.isWhole === isWhole ? cross.countsInAverages : !isWhole} />
        <span>Still count its weights and smoke reviews for the pheno. Seeds add weight and change the buds, so a fully seeded plant is best left out.</span>
      </label>
    </>
  );
}

/** How much pollen was collected and where it is (T119). `pollen` is what's being changed. */
export function PollenInputs({ pollen }: { pollen?: Pick<Pollen, "amount" | "unit" | "keptWhere"> }) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">How much pollen</span>
          <input name="pollenAmount" type="text" inputMode="decimal" autoComplete="off" required placeholder="2" defaultValue={pollen?.amount ?? ""} className={`${inputClass} w-28`} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">In</span>
          <select name="pollenUnit" defaultValue={pollen?.unit ?? "vials"} className={inputClass}>
            {Object.entries(POLLEN_UNITS).map(([unit, name]) => (
              <option key={unit} value={unit}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Where it&apos;s kept (optional)</span>
        <input name="keptWhere" maxLength={MAX_BREEDING_TEXT} autoComplete="off" placeholder="Freezer, vial 3" defaultValue={pollen?.keptWhere ?? ""} className={inputClass} />
      </label>
    </>
  );
}
