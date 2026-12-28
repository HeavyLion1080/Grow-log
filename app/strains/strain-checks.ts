import { isOrigin, type Origin } from "../../db/origins";
import type { PhenoSex } from "../../db/pheno-sex";
import { readFlowerTime, toColumns, type TimeColumns } from "./flower-time";
import { MAX_PHENOS_PER_ADD, phenoNumberError } from "./pheno-range";

// The checks for a new strain and its phenos. Pure, so the server actions and the Import page
// (app/import) share them, and they can be tested.

export type StrainFields = {
  name: string;
  breeder: string;
  cross: string | null;
  origin: Origin;
  isAutoflower: boolean;
  /** Other names a search finds it by (T165). A sheet has none. */
  nicknames?: string[];
} & Partial<TimeColumns>;

export const MAX_NICKNAMES = 10;
export const MAX_NICKNAME_LENGTH = 50;

/**
 * The nicknames typed, split by commas or lines, without blanks, ones typed twice or the strain's
 * own name, or an error message. Another strain can have the same one: typing it then finds both.
 */
export function readNicknames(typed: string, strain: string): string[] | string {
  const names = new Map<string, string>();
  for (const part of typed.split(/[,;\n]/)) {
    const name = part.trim().replace(/\s+/g, " ");
    if (!name || name.toLowerCase() === strain.toLowerCase()) continue;
    if (name.length > MAX_NICKNAME_LENGTH) {
      return `A nickname can't be longer than ${MAX_NICKNAME_LENGTH} characters. Put a comma between two.`;
    }
    if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  if (names.size > MAX_NICKNAMES) return `A strain can have up to ${MAX_NICKNAMES} nicknames.`;
  return [...names.values()];
}

/** Trims and checks what was typed for a strain, or says what's wrong. */
export function checkStrainFields(typed: {
  name: string;
  breeder: string;
  cross: string;
  origin: unknown;
  isAutoflower: boolean;
  nicknames?: string;
  /** How long until it's ready (T47). A sheet has none. */
  flowerTime?: string;
}): (StrainFields & TimeColumns & { nicknames: string[]; error?: undefined }) | { error: string } {
  const name = typed.name.trim();
  const breeder = typed.breeder.trim();
  const cross = typed.cross.trim() || null;
  const { origin, isAutoflower } = typed;

  if (!name) return { error: "Strain name is required." };
  if (!breeder) return { error: "Breeder is required." };
  if (!isOrigin(origin)) return { error: "Pick seed or clone." };
  const nicknames = readNicknames(typed.nicknames ?? "", name);
  if (typeof nicknames === "string") return { error: nicknames };
  const read = readFlowerTime(typed.flowerTime ?? "", isAutoflower);
  if (read.error !== undefined) return { error: read.error };
  return { name, breeder, cross, origin, isAutoflower, nicknames, ...toColumns(read.time) };
}

/** `isCut`: an outside cut on a strain that also has seeds (T216). */
export type PhenoRow = { number: number; isKeeper: boolean; isCut?: boolean; sex?: PhenoSex } & Partial<TimeColumns>;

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

/**
 * The one pheno of a strain added from a cut (T204). None or several, e.g. from a page opened
 * before the form had one box, is refused.
 */
export function checkCutPheno(
  rows: { raw: string; isKeeper: boolean }[],
): { phenoRows: PhenoRow[]; error?: undefined } | { error: string } {
  const checked = checkPhenoRows(rows);
  if (checked.error !== undefined) return checked;
  if (checked.phenoRows.length === 0) {
    return { error: "Type the cut's pheno number. No number? Use 1." };
  }
  if (checked.phenoRows.length > 1) {
    return {
      error:
        "A strain from a cut starts with one pheno number. Add the others after, with Add or remove phenos on its card. Nothing was added.",
    };
  }
  return checked;
}
