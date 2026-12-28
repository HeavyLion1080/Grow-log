"use server";

import { isId } from "@/app/notes/tag-checks";
import { isParentOfLot, seedLotError } from "../breeding/save-breeding";
import { readDetails, detailsKey } from "./pheno-details";
import { refresh, revalidatePath } from "next/cache";
import { and, desc, eq, isNull } from "drizzle-orm";
import { accessError } from "@/app/access/require-access";
import { db } from "@/db";
import { readCorners } from "@/db/corners";
import { DECISION_NAMES } from "@/db/pheno-decisions";
import { DEFAULT_USER_ID, phenoDecisions, phenoDecisionVoids, phenos, strains, users } from "@/db/schema";
import { MAX_NOTES_LENGTH } from "../batches/limits";
import { lockStrainsOf } from "../batches/saved-events";
import { readFlowerTime, timeOf, toColumns } from "../strains/flower-time";
import { loadDecisions, saveDecisions } from "./decision-data";
import { isDecision, phenoStatus, readReason } from "./pheno-status";
import { phenoTimeKey } from "./pheno-time";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DecidePhenoState = { error?: string; ok?: boolean };

/**
 * Makes a pheno a keeper, candidate, dropped or undecided, with an optional reason and note (T71, T72).
 * The same one again is fine, e.g. a keeper that proved itself on its second run.
 */
export async function decidePheno(formData: FormData): Promise<DecidePhenoState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const text = (name: string) => String(formData.get(name) ?? "");
  const phenoId = text("phenoId");
  const decision = formData.get("decision");
  const notes = text("notes").trim();
  if (!UUID.test(phenoId)) return { error: "Unknown pheno." };
  if (!isDecision(decision)) return { error: "Pick what it is." };
  const read = readReason(decision, text("detail"), text("detailText"));
  if (read.error !== undefined) return { error: read.error };
  // Undecided has no list to pick a reason from.
  const reason = decision === "undecided" ? null : read.reason;
  if (notes.length > MAX_NOTES_LENGTH) return { error: `The note can't be longer than ${MAX_NOTES_LENGTH} characters.` };

  let result: DecidePhenoState;
  try {
    result = await db.transaction(async (tx): Promise<DecidePhenoState> => {
      // The strain before its phenos, like updatePhenoMarks.
      const [found] = await tx.select({ strainId: phenos.strainId }).from(phenos).where(eq(phenos.id, phenoId));
      if (!found) return { error: "That pheno doesn't exist any more." };
      await tx.select({ id: strains.id }).from(strains).where(eq(strains.id, found.strainId)).for("update");
      const [pheno] = await tx
        .select({ isKeeper: phenos.isKeeper })
        .from(phenos)
        .where(eq(phenos.id, phenoId))
        .for("no key update");
      if (!pheno) return { error: "That pheno doesn't exist any more." };
      const now = phenoStatus(pheno.isKeeper, (await loadDecisions(tx, [phenoId])).get(phenoId)?.latest);
      if (now !== text("was")) {
        return { error: `It's ${DECISION_NAMES[now].toLowerCase()} now, maybe changed on another device. Press Cancel, then open the form again.` };
      }
      if (now === decision && !reason && !notes) {
        return { error: `It's ${DECISION_NAMES[now].toLowerCase()} already. Add a reason or note, or pick something else.` };
      }
      await saveDecisions(tx, [{ phenoId, decision, reason, notes: notes || null }]);
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("decidePheno failed", err);
    return { error: "Couldn't save it. Nothing was changed. Please try again." };
  }
  // Also after an error, so a page left open shows what it is now.
  refresh();
  return result;
}

/**
 * Takes back a pheno's last decision, made by mistake (T256): it's what it was before, and the wrong one
 * stays, hidden. Only the last one, since a later one says what it was then.
 */
export async function takeBackDecision(decisionId: string): Promise<DecidePhenoState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (typeof decisionId !== "string" || !UUID.test(decisionId)) return { error: "Reload the page and try again." };

  let result: DecidePhenoState;
  try {
    result = await db.transaction(async (tx): Promise<DecidePhenoState> => {
      const [made] = await tx.select().from(phenoDecisions).where(eq(phenoDecisions.id, decisionId));
      if (!made) return { error: "That pheno doesn't exist any more." };
      const { phenoId } = made;
      // The strain before its phenos, like decidePheno.
      await lockStrainsOf(tx, [phenoId]);
      const [pheno] = await tx.select({ isKeeper: phenos.isKeeper }).from(phenos).where(eq(phenos.id, phenoId)).for("no key update");
      const [last] = await tx
        .select({ id: phenoDecisions.id })
        .from(phenoDecisions)
        .leftJoin(phenoDecisionVoids, eq(phenoDecisionVoids.decisionId, phenoDecisions.id))
        .where(and(eq(phenoDecisions.phenoId, phenoId), isNull(phenoDecisionVoids.decisionId)))
        .orderBy(desc(phenoDecisions.createdAt))
        .limit(1);
      // The tick wins over the decisions, and older code changes only that (phenoStatus).
      if (last?.id !== made.id || pheno?.isKeeper !== (made.decision === "keeper")) {
        return { error: "It was changed since this page opened, maybe on another device. Nothing was taken back." };
      }
      await tx.insert(phenoDecisionVoids).values({ decisionId, userId: DEFAULT_USER_ID });
      await tx.update(phenos).set({ isKeeper: made.wasKeeper }).where(eq(phenos.id, phenoId));
      return { ok: true };
    });
  } catch (err) {
    console.error("takeBackDecision failed", err);
    return { error: "Couldn't take it back. Nothing was changed. Please try again." };
  }
  // Also after an error, so a page left open shows what it is now.
  refresh();
  return result;
}

export type PhenoTimeState = { error?: string; ok?: boolean };

/** Saves a pheno's own flowering time (T47), or takes it off if it's empty. */
export async function savePhenoTime(formData: FormData): Promise<PhenoTimeState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const phenoId = String(formData.get("phenoId") ?? "");
  if (!UUID.test(phenoId)) return { error: "Unknown pheno." };

  let result: PhenoTimeState;
  try {
    result = await db.transaction(async (tx): Promise<PhenoTimeState> => {
      // Its strain first, looked up again after the lock, since a whole pop can move to another one (T62).
      await lockStrainsOf(tx, [phenoId]);
      const [pheno] = await tx
        .select({ isAutoflower: strains.isAutoflower, flowerDaysMin: phenos.flowerDaysMin, flowerDaysMax: phenos.flowerDaysMax, flowerDaysFromSeed: phenos.flowerDaysFromSeed })
        .from(phenos)
        .innerJoin(strains, eq(phenos.strainId, strains.id))
        .where(eq(phenos.id, phenoId))
        .for("no key update", { of: phenos });
      if (!pheno) return { error: "That pheno doesn't exist any more." };
      if (phenoTimeKey(pheno.isAutoflower, timeOf(pheno, pheno.isAutoflower)) !== formData.get("opened")) {
        return { error: "This time or its strain was changed after you opened this form. Nothing was saved. Press Cancel, then open it again." };
      }
      const read = readFlowerTime(String(formData.get("flowerTime") ?? ""), pheno.isAutoflower);
      if (read.error !== undefined) return { error: read.error };
      await tx.update(phenos).set(toColumns(read.time)).where(eq(phenos.id, phenoId));
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was typed.
    console.error("savePhenoTime failed", err);
    return { error: "Couldn't save it. Nothing was changed. Please try again." };
  }
  // Also after an error, so a page left open shows what it is now.
  refresh();
  return result;
}

/** Saves where a pheno came from and when its sex showed (T161, T223, T226). Refused if it changed since the form opened. */
export async function savePhenoDetails(formData: FormData): Promise<PhenoTimeState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = (name: string) => String(formData.get(name) ?? "");
  const phenoId = get("phenoId");
  if (!UUID.test(phenoId)) return { error: "Unknown pheno." };
  // Today where the day starts first. The form already stops at the grower's own today.
  const read = readDetails(get, new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10));
  if (read.error !== undefined) return { error: read.error };
  let result: PhenoTimeState;
  try {
    result = await db.transaction(async (tx): Promise<PhenoTimeState> => {
      const [pheno] = await tx.select().from(phenos).where(eq(phenos.id, phenoId)).for("no key update");
      if (!pheno) return { error: "That pheno doesn't exist any more." };
      if (detailsKey(pheno) !== get("opened")) return { error: "This was changed after you opened this form. Nothing was saved. Press Cancel, then open it again." };
      const seedError = read.seedLotId && read.seedLotId !== pheno.seedLotId && (isId(read.seedLotId) ? await seedLotError(tx, read.seedLotId, { strainId: pheno.strainId, count: 1 }) : "Unknown seeds.");
      if (seedError) return { error: seedError };
      if (read.seedLotId && read.seedLotId !== pheno.seedLotId && (await isParentOfLot(tx, read.seedLotId, phenoId))) return { error: "Those seeds came from this pheno, so it can't have come from them." };
      await tx.update(phenos).set({ ...read, sexSeenOn: pheno.sex ? read.sexSeenOn : null }).where(eq(phenos.id, phenoId));
      return { ok: true };
    });
  } catch (err) {
    console.error("savePhenoDetails failed", err);
    return { error: "Couldn't save it. Nothing was changed. Please try again." };
  }
  refresh();
  return result;
}

/** How much each corner of the chart counts in Overall (T324), for the whole app. */
export async function saveCornerCounts(formData: FormData): Promise<PhenoTimeState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const read = readCorners((name) => String(formData.get(name) ?? ""));
  if (read.error !== undefined) return { error: read.error };
  try {
    await db.update(users).set({ cornerCounts: read.counts }).where(eq(users.id, DEFAULT_USER_ID));
  } catch (err) {
    console.error("saveCornerCounts failed", err);
    return { error: "Couldn't save it. Nothing was changed. Please try again." };
  }
  // Today's list and every pheno's page show Overall too.
  revalidatePath("/", "layout");
  return { ok: true };
}
