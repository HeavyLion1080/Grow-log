// Crosses, pollen and seeds (T118 to T121). Plain constants, safe to import from client components (no
// Drizzle imports). The database checks the same lists and limits.

/** Where the pollen of a cross came from. */
export const FATHER_KINDS = {
  pheno: "A plant in the app",
  pollen: "Pollen you kept",
  several: "One of several males",
  typed: "A plant that isn't in the app",
  unknown: "Not known",
} as const;
export type FatherKind = keyof typeof FATHER_KINDS;

/** What the pollen's plant was. A female only makes pollen when she's reversed or herms, and her seeds are feminized. */
export type PollenFrom = "male" | "female";

export const POLLEN_UNITS = { vials: "vials", grams: "grams" } as const;
export type PollenUnit = keyof typeof POLLEN_UNITS;

/** Father names, where something is kept, and where seeds were bought. */
export const MAX_BREEDING_TEXT = 100;
export const MAX_SEEDS = 100_000;

/** What has no spot of its own yet (T121). The rest of a pheno's traits is worked out from what's logged. */
export const TRAITS = {
  shape: { name: "Plant shape", choices: { short: "Short and bushy", medium: "Medium", tall: "Tall and stretchy" } },
  buds: { name: "Bud structure", choices: { dense: "Dense nugs", colas: "Long colas", foxtails: "Foxtails", airy: "Airy" } },
  feeder: { name: "Feeding", choices: { light: "Light feeder", normal: "Normal", heavy: "Heavy feeder" } },
  mold: { name: "Mold and mildew", choices: { weak: "Gets it easily", normal: "Normal", strong: "Stands up to it" } },
  pests: { name: "Pests", choices: { weak: "Gets them easily", normal: "Normal", strong: "Stands up to them" } },
  stress: { name: "Stress", choices: { herms: "Herms easily", normal: "Normal", tough: "Takes a lot" } },
} as const;
export type Trait = keyof typeof TRAITS;
export type Traits = Partial<Record<Trait, string>> & { color?: string; thc?: number; cbd?: number };
