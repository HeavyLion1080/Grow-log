import { formatCalendarDay } from "../batches/format-day";
import { type FatherKind, MAX_BREEDING_TEXT, MAX_SEEDS, POLLEN_UNITS, type PollenFrom, type PollenUnit, TRAITS, type Trait, type Traits } from "../../db/breeding";

// Crosses, pollen and seeds (T118 to T120). Plain functions, tested without a database. Everything about how
// a cross is related, what its seeds are and what's left is worked out here, never stored.

/** A cross that counts, with what's known about its father. */
export type Cross = {
  id: string;
  /** The mother's batch and pheno. */
  batchId: string;
  batchLabel: string;
  motherPhenoId: string;
  at: Date;
  isEstimated: boolean;
  notes: string | null;
  fatherKind: FatherKind;
  /** Also of kept pollen: the plant it was taken from. */
  fatherPhenoId?: string;
  fatherName: string | null;
  pollenId: string | null;
  pollenUsed: number | null;
  /** As typed, for a father the app doesn't know. */
  pollenFrom: PollenFrom | null;
  isWhole: boolean;
  countsInAverages: boolean;
};

export type BredPheno = { id: string; strainId: string; name: string; sex: "male" | "female" | null; seedLotId: string | null; /** Its strain is a cross from seed. */ isFromSeed: boolean; /** A female that made pollen: reversed, or hermed. */ madePollen: boolean };

export type SeedLot = {
  id: string;
  strainId: string;
  strainName: string;
  crossId: string | null;
  seedCount: number;
  gotOn: string | null;
  keptWhere: string | null;
  isFeminized: boolean | null;
  notes: string | null;
};

export type Parents = { mother?: string; father?: string };

/** What the pollen came from, or undefined if nobody knows. */
export function pollenFromOf(cross: Pick<Cross, "fatherKind" | "fatherPhenoId" | "pollenFrom">, phenoById: (id: string) => BredPheno | undefined): PollenFrom | undefined {
  if (cross.fatherKind === "several") return "male";
  const father = cross.fatherPhenoId ? phenoById(cross.fatherPhenoId) : undefined;
  if (father) return father.sex ?? (father.madePollen ? "female" : undefined);
  return cross.pollenFrom ?? undefined;
}

export const seedsText = (from: PollenFrom | undefined) =>
  from === "male" ? "Regular seeds: pollen from a male" : from === "female" ? "Feminized seeds: pollen from a female that was reversed or hermed" : "Not known if the seeds are regular or feminized";

/** A pheno's mother and father, through the seeds it was popped from. */
export function parentsOf(phenoId: string, all: { phenoById: (id: string) => BredPheno | undefined; lotById: (id: string) => SeedLot | undefined; crossById: (id: string) => Cross | undefined }): (Parents & { crossId: string }) | undefined {
  const lotId = all.phenoById(phenoId)?.seedLotId;
  const crossId = lotId && all.lotById(lotId)?.crossId;
  const cross = crossId ? all.crossById(crossId) : undefined;
  return cross && { crossId: cross.id, mother: cross.motherPhenoId, father: cross.fatherPhenoId };
}

/** Everything it comes from that the app knows, itself not. The count guards a loop. */
function ancestors(phenoId: string, parents: (id: string) => Parents | undefined): Set<string> {
  const found = new Set<string>();
  const open = [phenoId];
  while (open.length > 0 && found.size < 500) {
    const own = parents(open.pop()!);
    for (const id of [own?.mother, own?.father]) {
      if (!id || found.has(id)) continue;
      found.add(id);
      open.push(id);
    }
  }
  return found;
}

/** How a mother and father are related, as far as the app knows. Undefined without a known father. */
export function relation(mother: string, father: string | undefined, all: { phenoById: (id: string) => BredPheno | undefined; parents: (id: string) => Parents | undefined }): string | undefined {
  if (!father) return undefined;
  // Clones share their pheno, so this is the same plant.
  if (mother === father) return "Selfed: the same plant is mother and father";
  if (ancestors(mother, all.parents).has(father) || ancestors(father, all.parents).has(mother)) return "Backcross: one parent comes from the other";
  const [m, f] = [all.parents(mother), all.parents(father)];
  const shared = [m?.mother, m?.father].filter((id) => id && [f?.mother, f?.father].includes(id)).length;
  const pair = (p?: Parents) => (p?.mother && p.father ? [p.mother, p.father].sort().join() : undefined);
  if (shared > 0) return pair(m) && pair(m) === pair(f) ? "Sibling cross: both have the same parents" : "Half siblings: they share a parent";
  // E.g. an aunt and her nephew, or cousins.
  const before = ancestors(father, all.parents);
  if ([...ancestors(mother, all.parents)].some((id) => before.has(id))) return "Related: they come from the same plant further back";
  const [mp, fp] = [all.phenoById(mother), all.phenoById(father)];
  // Two plants out of the same seeds, e.g. of one breeder's pack.
  if (mp && mp.strainId === fp?.strainId && mp.isFromSeed) return "Sibling cross, probably: the same strain from seed";
  return "Outcross: not related, as far as the app knows";
}

export type Pollen = {
  id: string;
  phenoId: string;
  batchId: string;
  name: string;
  at: Date;
  isEstimated: boolean;
  amount: number;
  unit: PollenUnit;
  keptWhere: string | null;
  goneOn: string | null;
};

const thousandth = (n: number) => Math.round(n * 1000) / 1000;

/** What's left of it: nothing once it was thrown out. Never below 0, e.g. after a typo in what was used. */
export function pollenLeft(pollen: Pick<Pollen, "id" | "amount" | "goneOn">, crosses: Pick<Cross, "pollenId" | "pollenUsed">[]): number {
  if (pollen.goneOn) return 0;
  return Math.max(0, thousandth(pollen.amount - crosses.reduce((n, c) => n + (c.pollenId === pollen.id ? (c.pollenUsed ?? 0) : 0), 0)));
}

export const pollenAmount = (n: number, unit: PollenUnit) => (unit === "grams" ? `${n} g` : `${n} ${n === 1 ? "vial" : "vials"}`);

/** How a plant from the seeds did. `cameUp` is undefined while nobody said. */
export type Seedling = { phenoId: string; sex: "male" | "female" | null; hermed: boolean; cameUp: boolean };

export function lotStats(lot: Pick<SeedLot, "seedCount">, popped: Seedling[]) {
  const sexed = popped.filter((p) => p.sex);
  const count = (isIt: (p: Seedling) => boolean) => popped.filter(isIt).length;
  return {
    popped: popped.length,
    left: Math.max(0, lot.seedCount - popped.length),
    cameUp: count((p) => p.cameUp),
    males: count((p) => p.sex === "male"),
    females: count((p) => p.sex === "female"),
    notSexed: popped.length - sexed.length,
    herms: count((p) => p.hermed),
    /** Of the ones whose sex is known. */
    maleShare: sexed.length > 0 ? Math.round((100 * count((p) => p.sex === "male")) / sexed.length) : undefined,
    hermShare: popped.length > 0 ? Math.round((100 * count((p) => p.hermed)) / popped.length) : undefined,
  };
}

/** What a male or a herm out of feminized seeds may mean. Never as a sure answer. */
export function feminizedHints(stats: { males: number; herms: number }): string[] {
  return [
    stats.males > 0 ? `${stats.males} male${stats.males === 1 ? "" : "s"} out of feminized seeds. That often means stray pollen or mixed-up seeds.` : "",
    stats.herms > 0 ? `${stats.herms} hermed. That can be in the parents' genetics, or stress like a light leak.` : "",
  ].filter(Boolean);
}

// The forms.

const readText = (typed: string, what: string): { value: string | null; error?: undefined } | { error: string } => {
  const value = typed.trim();
  return value.length > MAX_BREEDING_TEXT ? { error: `${what} can't be longer than ${MAX_BREEDING_TEXT} characters.` } : { value: value || null };
};

/** An amount like "1.5", or null for an empty box. */
function readAmount(typed: string): number | null | undefined {
  const text = typed.trim().replace(",", ".");
  if (!text) return null;
  const n = /^\d+(\.\d{1,3})?$/.test(text) ? Number(text) : NaN;
  return n > 0 && n <= 10_000 ? n : undefined;
}

export type CrossFields = Pick<Cross, "fatherKind" | "fatherName" | "pollenId" | "pollenUsed" | "pollenFrom" | "isWhole" | "countsInAverages"> & { fatherPhenoId: string | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readCross(get: (name: string) => string): { value: CrossFields; error?: undefined } | { error: string } {
  const fatherKind = get("fatherKind") as FatherKind;
  const none = { fatherPhenoId: null, fatherName: null, pollenId: null, pollenUsed: null, pollenFrom: null };
  const shared = { isWhole: get("covers") !== "part", countsInAverages: get("countsInAverages") === "on" };
  const from = get("pollenFrom");
  const pollenFrom = from === "male" || from === "female" ? from : null;
  switch (fatherKind) {
    case "pheno":
      return UUID.test(get("fatherPhenoId")) ? { value: { ...none, ...shared, fatherKind, fatherPhenoId: get("fatherPhenoId").toLowerCase() } } : { error: "Pick the plant the pollen is from." };
    case "pollen": {
      if (!UUID.test(get("pollenId"))) return { error: "Pick the pollen you used." };
      const used = readAmount(get("pollenUsed"));
      if (used === undefined) return { error: "How much pollen you used must be a number above 0, like 0.5." };
      return { value: { ...none, ...shared, fatherKind, pollenId: get("pollenId").toLowerCase(), pollenUsed: used } };
    }
    case "several":
    case "typed": {
      const name = readText(get("fatherName"), "The father");
      if (name.error !== undefined) return name;
      if (fatherKind === "typed" && !name.value) return { error: "Type what the father is." };
      return { value: { ...none, ...shared, fatherKind, fatherName: name.value, pollenFrom: fatherKind === "typed" ? pollenFrom : null } };
    }
    case "unknown":
      return { value: { ...none, ...shared, fatherKind, pollenFrom } };
    default:
      return { error: "Pick where the pollen came from." };
  }
}

export type PollenFields = Pick<Pollen, "amount" | "unit" | "keptWhere">;
export function readPollen(get: (name: string) => string): { value: PollenFields; error?: undefined } | { error: string } {
  const amount = readAmount(get("pollenAmount"));
  if (!amount) return { error: "How much pollen must be a number above 0, like 2 or 0.5." };
  const unit = get("pollenUnit") as PollenUnit;
  if (!Object.hasOwn(POLLEN_UNITS, unit)) return { error: "Pick vials or grams." };
  const kept = readText(get("keptWhere"), "Where it's kept");
  return kept.error !== undefined ? kept : { value: { amount, unit, keptWhere: kept.value } };
}

export type LotFields = Pick<SeedLot, "seedCount" | "gotOn" | "keptWhere" | "notes">;
export function readLot(get: (name: string) => string, today: string): { value: LotFields; error?: undefined } | { error: string } {
  const seedCount = /^\d+$/.test(get("seedCount").trim()) ? Number(get("seedCount")) : 0;
  if (seedCount < 1 || seedCount > MAX_SEEDS) return { error: `How many seeds must be a whole number from 1 to ${MAX_SEEDS.toLocaleString("en-US")}.` };
  const gotOn = get("gotOn");
  if (gotOn && (!/^20\d\d-\d\d-\d\d$/.test(gotOn) || Number.isNaN(Date.parse(gotOn)) || gotOn > today)) return { error: "Pick a valid day that isn't in the future." };
  const kept = readText(get("keptWhere"), "Where they're kept");
  if (kept.error !== undefined) return kept;
  const notes = get("notes").replaceAll("\r\n", "\n").trim();
  if (notes.length > 2000) return { error: "Notes can't be longer than 2000 characters." };
  return { value: { seedCount, gotOn: gotOn || null, keptWhere: kept.value, notes: notes || null } };
}

/** What a breeder wants to know that isn't logged anywhere else (T121). */
export function readTraits(get: (name: string) => string): { value: Traits; error?: undefined } | { error: string } {
  const value: Traits = {};
  for (const trait of Object.keys(TRAITS) as Trait[]) {
    const picked = get(trait);
    if (!picked) continue;
    if (!Object.hasOwn(TRAITS[trait].choices, picked)) return { error: `Pick one of the choices for ${TRAITS[trait].name.toLowerCase()}.` };
    value[trait] = picked;
  }
  const color = readText(get("color"), "Bud color");
  if (color.error !== undefined) return color;
  if (color.value) value.color = color.value;
  for (const name of ["thc", "cbd"] as const) {
    const typed = get(name).trim().replace(",", ".");
    if (!typed) continue;
    const n = /^\d+(\.\d{1,2})?$/.test(typed) ? Number(typed) : NaN;
    if (!(n >= 0 && n <= 100)) return { error: `${name.toUpperCase()} must be a percent from 0 to 100.` };
    value[name] = n;
  }
  return { value };
}

/** The picked traits in words. */
export function traitRows(traits: Traits): { name: string; value: string }[] {
  const picked = (Object.keys(TRAITS) as Trait[]).flatMap((trait) => {
    const { name, choices } = TRAITS[trait];
    const said = (choices as Record<string, string>)[traits[trait] ?? ""];
    return said ? [{ name, value: said }] : [];
  });
  return [
    ...picked,
    ...(traits.color ? [{ name: "Bud color", value: traits.color }] : []),
    ...(traits.thc !== undefined ? [{ name: "THC", value: `${traits.thc}%` }] : []),
    ...(traits.cbd !== undefined ? [{ name: "CBD", value: `${traits.cbd}%` }] : []),
  ];
}

// What a form showed, as one text, so one left open can't save over a change.
export const crossKey = (c: CrossFields) => JSON.stringify([c.fatherKind, c.fatherPhenoId, c.fatherName, c.pollenId, c.pollenUsed, c.pollenFrom, c.isWhole, c.countsInAverages]);
export const pollenKey = (p: PollenFields & Pick<Pollen, "goneOn">) => JSON.stringify([p.amount, p.unit, p.keptWhere, p.goneOn]);
export const lotKey = (l: LotFields & Pick<SeedLot, "isFeminized">) => JSON.stringify([l.seedCount, l.gotOn, l.keptWhere, l.notes, l.isFeminized]);

/** A new name for a cross's seeds, e.g. "Gelato x Runtz". */
export const crossName = (mother: string, father: string | undefined) => `${mother} x ${father ?? "unknown"}`;

/** A lot in a dropdown, e.g. "80 left, fridge, jar 2, Dec 3, 2026". */
export const lotName = (lot: Pick<SeedLot, "keptWhere" | "gotOn" | "crossId">, left: number) =>
  [`${left} left`, lot.crossId ? "own cross" : "bought", lot.keptWhere, lot.gotOn && formatCalendarDay(lot.gotOn)].filter(Boolean).join(", ");
