"use server";

import { accessError } from "@/app/access/require-access";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { DEFAULT_USER_ID, users } from "@/db/schema";
import { lockSettings } from "./load-settings";
import { readSettings, settingsValues } from "./settings";

export type UpdateSettingsState = { error?: string; ok?: boolean; isStale?: boolean };

/** Saves the grower's settings. Changes nothing that's already logged. */
export async function updateSettings(formData: FormData): Promise<UpdateSettingsState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const fields = readSettings(formData);
  if (fields.error !== undefined) return { error: fields.error };
  const opened = String(formData.get("opened") ?? "");

  let result: UpdateSettingsState;
  try {
    result = await db.transaction(async (tx): Promise<UpdateSettingsState> => {
      const now = await lockSettings(tx, "update");
      if (settingsValues(now) !== opened) {
        return {
          error: "The settings were changed on another device since this page opened. Nothing was saved. Check them and save again.",
          isStale: true,
        };
      }
      const { weighedAs, archivesMales, scanOpensForm, homeByRoom, asksForPhotos, jarLow, jarHigh, scoreWords } = fields;
      await tx.update(users).set({ weighedAs, archivesMales, scanOpensForm, homeByRoom, asksForPhotos, jarLow, jarHigh, scoreWords }).where(eq(users.id, DEFAULT_USER_ID));
      return { ok: true };
    });
  } catch (err) {
    // Returned instead of thrown so the form keeps what was picked.
    console.error("updateSettings failed", err);
    return { error: "Couldn't save the settings. Nothing was changed. Please try again." };
  }

  // Every page, not just this one: the weighing forms on pages already opened start on it too.
  if (result.ok || result.isStale) revalidatePath("/", "layout");
  return result;
}
