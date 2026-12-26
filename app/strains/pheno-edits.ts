import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { events } from "@/db/schema";
import type { Transaction } from "../batches/saved-events";
import { PHENO_EDIT_START } from "./pheno-use";

/** What every edit that gave a batch another pheno says (T159). On the server only. */
export async function loadPhenoEdits(on: Transaction | typeof db = db): Promise<string[]> {
  const rows = await on
    .select({ notes: events.notes })
    .from(events)
    .where(and(eq(events.type, "edited"), like(events.notes, `${PHENO_EDIT_START}%`)));
  return rows.map((r) => r.notes ?? "");
}
