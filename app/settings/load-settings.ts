import { eq } from "drizzle-orm";
import { db } from "@/db";
import { DEFAULT_USER_ID, users } from "@/db/schema";
import type { Transaction } from "../batches/saved-events";
import type { CornerCounts } from "@/db/corners";
import type { Settings } from "./settings";

// Server-side only.

const columns = { weighedAs: users.weighedAs, archivesMales: users.archivesMales, scanOpensForm: users.scanOpensForm, homeByRoom: users.homeByRoom, asksForPhotos: users.asksForPhotos, jarLow: users.jarLow, jarHigh: users.jarHigh, scoreWords: users.scoreWords };

/** The grower's settings. TODO: the logged-in user's, once logins exist (T34). */
export async function loadSettings(): Promise<Settings> {
  const [settings] = await db.select(columns).from(users).where(eq(users.id, DEFAULT_USER_ID));
  if (!settings) throw new Error("The default user is missing.");
  return settings;
}

/** How much each corner of a plant's chart counts in Overall (T324). Changed on the lists it sorts, not on Settings. */
export async function loadCornerCounts(): Promise<CornerCounts> {
  const [settings] = await db.select({ counts: users.cornerCounts }).from(users).where(eq(users.id, DEFAULT_USER_ID));
  return settings?.counts ?? {};
}

/** The same, kept from changing until the save is done. */
export async function lockSettings(tx: Transaction, strength: "share" | "update"): Promise<Settings> {
  const [settings] = await tx
    .select(columns)
    .from(users)
    .where(eq(users.id, DEFAULT_USER_ID))
    .for(strength === "share" ? "share" : "no key update");
  if (!settings) throw new Error("The default user is missing.");
  return settings;
}
