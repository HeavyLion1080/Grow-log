import { isOrigin, type Origin } from "../../db/origins";
import { MAX_PHENOS_PER_ADD, phenoNumberError } from "./pheno-range";

// The checks for a new strain and its phenos. Pure, so the server actions and the one-time import
// (scripts/import-grow.mts) share them, and they can be tested.

export type StrainFields = {
  name: string;
  breeder: string;
  cross: string | null;
  origin: Origin;
  isAutoflower: boolean;
};

/** Trims and checks what was typed for a strain, or says what's wrong. */
export function checkStrainFields(typed: {
  name: string;
  breeder: string;
  cross: string;
  origin: unknown;
  isAutoflower: boolean;
}): (StrainFields & { error?: undefined }) | { error: string } {
  const name = typed.name.trim();
  const breeder = typed.breeder.trim();
  const cross = typed.cross.trim() || null;
  const { origin, isAutoflower } = typed;

  if (!name) return { error: "Strain name is required." };
  if (!breeder) return { error: "Breeder is required." };
  if (!isOrigin(origin)) return { error: "Pick seed or clone." };
  return { name, breeder, cross, origin, isAutoflower };
}

export type PhenoRow = { number: number; isKeeper: boolean };

/** Checks the pheno numbers typed for a new strain. Blank ones are left out. */
export function checkPhenoRows(
  rows: { raw: string; isKeeper: boolean }[],
): { phenoRows: PhenoRow[]; error?: undefined } | { error: string } {
  const phenoRows: PhenoRow[] = [];
  for (const { raw, isKeeper } of rows) {
    if (!raw) continue; // blank rows are ignored
    // Digits only, so "1e3" or "0x10" isn't saved as another number.
    const number = /^#?\d+$/.test(raw) ? Number(raw.replace("#", "")) : NaN;
    const error = phenoNumberError(number, raw);
    if (error) return { error };
    if (phenoRows.some((p) => p.number === number)) {
      return { error: `Pheno #${number} is listed twice.` };
    }
    phenoRows.push({ number, isKeeper });
  }
  if (phenoRows.length > MAX_PHENOS_PER_ADD) {
    return { error: `You can add up to ${MAX_PHENOS_PER_ADD} phenos at a time.` };
  }
  return { phenoRows };
}
