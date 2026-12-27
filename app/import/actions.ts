"use server";

import { accessError } from "@/app/access/require-access";
import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { dayIn, pickedTime } from "../batches/event-time";
import { matchRooms } from "./existing-rooms";
import { fileError, takenMessage } from "./file-limits";
import { planImport } from "./import-plan";
import { importPreview, type ImportPreview } from "./preview";
import { importKey, lockForImport, readRooms, readTaken, saveImport } from "./save-import";
import { readXlsx, type Workbook } from "./xlsx";

export type ImportState = {
  error?: string;
  /** Everything wrong with the sheet. Nothing was saved. */
  problems?: string[];
  /** Rows left out as examples, also shown with problems. */
  skipped?: string[];
  /** Nothing saved yet: what would be. Send `key` back as acceptedKey to save it. */
  preview?: ImportPreview;
  key?: string;
  /** Saved. */
  done?: { batches: number; plants: number };
  /** The app has strains or batches, so it can't take an import (any more). */
  isTaken?: boolean;
};

/**
 * Imports an entry sheet (T75): rooms, strains, phenos and batches, all or nothing. Without the key
 * of what the grower was shown, it only checks the sheet and shows what would be saved.
 */
export async function importSheet(formData: FormData): Promise<ImportState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const file = formData.get("file");
  const timeZone = String(formData.get("timeZone") ?? "");
  const acceptedKey = String(formData.get("acceptedKey") ?? "");
  if (!(file instanceof File)) return { error: "Pick the file first." };
  const wrongFile = fileError(file.name, file.size);
  if (wrongFile) return { error: wrongFile };
  // Any valid day will do: this only checks the time zone, which dayIn would throw on.
  const badZone = pickedTime("2000-01-01", timeZone).error;
  if (badZone !== undefined) return { error: badZone };

  let workbook: Workbook;
  try {
    workbook = readXlsx(Buffer.from(await file.arrayBuffer()));
  } catch (err) {
    console.error("importSheet couldn't read the file", err);
    return { error: "Couldn't read that file. Open it in Excel or Google Sheets, save it as .xlsx again and pick the new one." };
  }

  let result: ImportState;
  try {
    result = await db.transaction(async (tx): Promise<ImportState> => {
      if (acceptedKey) await lockForImport(tx);
      // Postgres refuses every write from here, so checking can't save anything.
      else await tx.execute(sql`SET TRANSACTION READ ONLY`);

      const taken = await readTaken(tx);
      if (taken) return { error: takenMessage(taken), isTaken: true };

      const clock = { today: dayIn(timeZone, new Date()), timeZone };
      const { plan, problems, warnings, skipped } = planImport(workbook, clock);
      if (!plan) return { problems, skipped };
      const rooms = matchRooms(plan, await readRooms(tx));
      if (rooms.problems.length > 0) return { problems: rooms.problems, skipped };

      const key = importKey(plan, rooms.matches, clock);
      if (key !== acceptedKey) {
        return {
          error: acceptedKey
            ? "Something changed since the sheet was checked, so nothing was saved. This is what it would save now."
            : undefined,
          preview: importPreview(plan, rooms.matches, { warnings, skipped }, clock),
          key,
        };
      }
      await saveImport(tx, plan, rooms.matches);
      return { done: { batches: plan.counts.batches, plants: plan.counts.plants } };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps the file.
    console.error("importSheet failed", err);
    return {
      error: acceptedKey
        ? "Couldn't save the import. Please try again: if it was saved after all, the app says so and nothing goes in twice."
        : "Couldn't check the sheet. Please try again.",
    };
  }

  // Every page: the whole app was empty until now.
  if (result.done || result.isTaken) revalidatePath("/", "layout");
  return result;
}
