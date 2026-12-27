// Plain constants, safe to import from client components (no Drizzle imports).
// A pheno's sex (T124). Null in the database until the grower knows it. On the pheno, not the batch:
// its clones have the same genetics. A herm isn't a sex: it's a "herm" event on a batch.
export const PHENO_SEXES = ["male", "female"] as const;
export type PhenoSex = (typeof PHENO_SEXES)[number];

export const SEX_NAMES: Record<PhenoSex, string> = { male: "Male", female: "Female" };

export function isPhenoSex(value: unknown): value is PhenoSex {
  return PHENO_SEXES.some((s) => s === value);
}
