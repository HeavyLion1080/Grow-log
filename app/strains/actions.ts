"use server";

import { refresh } from "next/cache";
import { db } from "@/db";
import { phenos, strains } from "@/db/schema";

export type CreateStrainState = { error?: string; ok?: boolean };

// Postgres unique_violation, possibly wrapped by Drizzle.
function isUniqueViolation(err: unknown, constraint: string): boolean {
  for (let e: unknown = err; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const { code, constraint: c } = e as { code?: string; constraint?: string };
    if (code === "23505" && c === constraint) return true;
  }
  return false;
}

export async function createStrain(
  _prev: CreateStrainState,
  formData: FormData,
): Promise<CreateStrainState> {
  // TODO: check the logged-in user once logins exist.
  const name = String(formData.get("name") ?? "").trim();
  const breeder = String(formData.get("breeder") ?? "").trim();
  const cross = String(formData.get("cross") ?? "").trim() || null;

  if (!name) return { error: "Strain name is required." };
  if (!breeder) return { error: "Breeder is required." };

  // One number input per pheno row; checked keeper boxes send their row index.
  const keeperRows = new Set(formData.getAll("pheno_keeper").map(String));
  const rows = formData.getAll("pheno_number").map((value, i) => ({
    raw: String(value).trim(),
    isKeeper: keeperRows.has(String(i)),
  }));

  const phenoRows: { number: number; isKeeper: boolean }[] = [];
  for (const { raw, isKeeper } of rows) {
    if (!raw) continue; // blank rows are ignored
    const number = Number(raw);
    if (!Number.isInteger(number) || number < 1) {
      return { error: `Pheno number "${raw}" must be a whole number of 1 or more.` };
    }
    if (phenoRows.some((p) => p.number === number)) {
      return { error: `Pheno #${number} is listed twice.` };
    }
    phenoRows.push({ number, isKeeper });
  }

  const strainId = crypto.randomUUID();

  try {
    await db.transaction(async (tx) => {
      await tx.insert(strains).values({ id: strainId, name, cross, breeder });
      if (phenoRows.length > 0) {
        await tx
          .insert(phenos)
          .values(phenoRows.map((p) => ({ id: crypto.randomUUID(), strainId, ...p })));
      }
    });
  } catch (err) {
    if (isUniqueViolation(err, "strains_name_breeder_unique")) {
      return { error: `"${name}" from ${breeder} already exists.` };
    }
    throw err;
  }

  refresh();
  return { ok: true };
}
