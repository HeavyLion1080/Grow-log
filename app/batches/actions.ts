"use server";

import { refresh } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { batches, DEFAULT_USER_ID, events } from "@/db/schema";
import { MAX_PLANT_COUNT } from "./limits";

export type CreateBatchState = { error?: string; ok?: boolean };

/**
 * Turns a picked day (YYYY-MM-DD) into noon UTC, which is the same calendar day
 * in every US time zone. Returns undefined if it isn't a real date.
 */
function noonUtc(day: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const date = new Date(`${day}T12:00:00Z`);
  // Rejects days like Feb 30, which would otherwise be invalid or roll over.
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return undefined;
  return date;
}

/** Today's date in the time zone furthest ahead (UTC+14), since the server can't see the grower's. */
function latestTodayAnywhere(): string {
  return new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Saves a batch with its "cloned" and first "moved" events, all or nothing. */
export async function createBatch(formData: FormData): Promise<CreateBatchState> {
  // TODO: check the logged-in user once logins exist.
  const phenoId = String(formData.get("phenoId") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  const startingPlantCount = Number(formData.get("plantCount"));
  const isMother = formData.get("isMother") === "on";
  const zoneId = String(formData.get("zoneId") ?? "");
  const day = String(formData.get("date") ?? "");
  const occurredAt = noonUtc(day);

  if (!phenoId) return { error: "Pick a strain and pheno." };
  if (!label) return { error: "Label is required." };
  if (
    !Number.isInteger(startingPlantCount) ||
    startingPlantCount < 1 ||
    startingPlantCount > MAX_PLANT_COUNT
  ) {
    return { error: `Plant count must be a whole number from 1 to ${MAX_PLANT_COUNT}.` };
  }
  if (!zoneId) return { error: "Pick a starting zone." };
  if (!occurredAt) return { error: "Pick a valid date." };
  if (day > latestTodayAnywhere()) return { error: "The date can't be in the future." };

  const batchId = crypto.randomUUID();

  try {
    await db.transaction(async (tx) => {
      await tx.insert(batches).values({ id: batchId, phenoId, label, startingPlantCount, isMother });

      // Events sort by occurredAt, then createdAt. The column default, now(), is the same
      // for a whole transaction, so use the real clock and insert "moved" after "cloned".
      for (const type of ["cloned", "moved"] as const) {
        await tx.insert(events).values({
          id: crypto.randomUUID(),
          type,
          occurredAt,
          batchId,
          userId: DEFAULT_USER_ID,
          zoneId,
          createdAt: sql`clock_timestamp()`,
        });
      }
    });
  } catch (err) {
    if (isUniqueViolation(err, "batches_pheno_id_label_unique")) {
      return { error: `This pheno already has a batch labeled "${label}".` };
    }
    // Returned instead of thrown so the form keeps what was typed.
    console.error("createBatch failed", err);
    return { error: "Couldn't save the batch. Please try again." };
  }

  refresh();
  return { ok: true };
}
