"use server";

import { refresh } from "next/cache";
import { db } from "@/db";
import { and, eq, inArray } from "drizzle-orm";
import { phenos, strains } from "@/db/schema";
import { MAX_PHENOS_PER_ADD, phenoRange } from "./pheno-range";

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
  if (phenoRows.length > MAX_PHENOS_PER_ADD) {
    return { error: `You can add up to ${MAX_PHENOS_PER_ADD} phenos at a time.` };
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

export type AddPhenosState = { error?: string; added?: string };

/** Adds a run of phenos (e.g. a second seed pack) to an existing strain. */
export async function addPhenos(
  _prev: AddPhenosState,
  formData: FormData,
): Promise<AddPhenosState> {
  // TODO: check the logged-in user once logins exist.
  const strainId = String(formData.get("strainId") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(strainId)) {
    return { error: "Unknown strain." };
  }
  const numbers = phenoRange(Number(formData.get("start")), Number(formData.get("count")));
  if (typeof numbers === "string") return { error: numbers };

  const taken = await db
    .select({ number: phenos.number })
    .from(phenos)
    .where(and(eq(phenos.strainId, strainId), inArray(phenos.number, numbers)))
    .orderBy(phenos.number);
  if (taken.length > 0) {
    const list = taken.map((p) => `#${p.number}`).join(", ");
    return { error: `${list} already ${taken.length === 1 ? "exists" : "exist"}. Nothing was added.` };
  }

  try {
    await db
      .insert(phenos)
      .values(numbers.map((number) => ({ id: crypto.randomUUID(), strainId, number })));
  } catch (err) {
    if (isUniqueViolation(err, "phenos_strain_id_number_unique")) {
      return { error: "Some of those pheno numbers already exist. Nothing was added." };
    }
    throw err;
  }

  refresh();
  const first = numbers[0];
  const last = numbers[numbers.length - 1];
  return { added: first === last ? `Added #${first}.` : `Added #${first}–#${last}.` };
}
