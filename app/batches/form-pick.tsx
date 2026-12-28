"use client";

import { useRef } from "react";
import type { Decision } from "@/db/pheno-decisions";
import type { PhenoSex } from "@/db/pheno-sex";
import type { Choice } from "./batch-view";
import { phenoMarks } from "./form-pick-labels";
import { HiddenSelect, useHiddenSelect } from "./hidden-select";
import { MAX_PLAIN_CHOICES, SearchPick } from "./search-pick";

type Props = {
  label: string;
  /** The field's name in the form. Left out if the form doesn't send it. */
  name?: string;
  /** Shown while nothing is picked, e.g. "Pick a strain". */
  placeholder: string;
  /** The picked choice, or "" for none. */
  value: string;
  choices: Choice[];
  disabled?: boolean;
  onPick: (value: string) => void;
};

/**
 * A required dropdown in a form, for a strain or a pheno (T100). A long list can be typed in, like
 * the filters. A short one stays the phone's own dropdown.
 */
export function FormPick(props: Props) {
  const { label, name, placeholder, value, choices, disabled, onPick } = props;
  if (choices.length > MAX_PLAIN_CHOICES) return <LongPick {...props} />;
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <select
        name={name}
        required
        disabled={disabled}
        autoComplete="off"
        value={value}
        onChange={(e) => onPick(e.target.value)}
        className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
      >
        <option value="">{placeholder}</option>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function LongPick({ label, name, placeholder, value, choices, disabled, onPick }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const { selectRef, isMissing, pick, onInvalid } = useHiddenSelect(boxRef);
  return (
    <div ref={boxRef} className="flex min-w-0 flex-col gap-1">
      <HiddenSelect
        selectRef={selectRef}
        onInvalid={onInvalid}
        name={name}
        value={value}
        choices={choices}
        disabled={disabled}
        onPick={onPick}
      />
      <SearchPick
        label={label}
        all={placeholder}
        isRequired
        disabled={disabled}
        value={value}
        choices={choices}
        onPick={(picked) => pick(picked ?? "")}
      />
      {isMissing && !value && <p className="text-sm text-red-600">{placeholder}.</p>}
    </div>
  );
}

/** The strains to pick from, named like "Gelato (Barney's Farm)". Nicknames find them too (T165). */
export function strainChoices(
  strains: { id: string; name: string; breeder: string; nicknames: string[] }[],
): Choice[] {
  return strains.map((s) => ({
    value: s.id,
    label: `${s.name} (${s.breeder})`,
    keywords: s.nicknames.join(", "),
  }));
}

/** The phenos to pick from, lowest number first, so typing "4" lists #4 before #40. */
export function phenoChoices(
  phenos: { id: string; number: number; status: Decision; isOutsideCut: boolean; sex: PhenoSex | null }[],
): Choice[] {
  return phenos.map((p) => ({ value: p.id, label: `#${p.number}${phenoMarks(p)}` }));
}
