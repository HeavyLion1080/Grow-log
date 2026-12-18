import { phenos, strains } from "@/db/schema";
import type { Transaction } from "@/app/batches/saved-events";
import type { PhenoRow, StrainFields } from "./strain-checks";

// Server-side only. Saves a new strain with its phenos, shared by createStrain and the one-time
// import (scripts/import-grow.mts). Not a "use server" file: nothing here may be called from the
// browser. Types only from saved-events, so this never loads db/index.ts.

/** Saves a strain and its phenos. Returns each pheno's ID by its number. */
export async function insertStrain(
  tx: Transaction,
  strain: StrainFields & { id: string },
  phenoRows: PhenoRow[],
): Promise<Map<number, string>> {
  await tx.insert(strains).values(strain);
  const made = phenoRows.map((p) => ({ id: crypto.randomUUID(), strainId: strain.id, ...p }));
  if (made.length > 0) await tx.insert(phenos).values(made);
  return new Map(made.map((p) => [p.number, p.id]));
}
