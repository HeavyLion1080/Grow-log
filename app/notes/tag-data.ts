import { asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { noteTags } from "@/db/schema";
import type { Tag } from "./tag-checks";

// Server-side only.

/** Every tag by name, hidden ones too. */
export async function loadTags(): Promise<Tag[]> {
  const rows = await db.select().from(noteTags).orderBy(asc(sql`lower(${noteTags.name})`));
  return rows.map(({ id, name, removedAt }) => ({ id, name, isHidden: removedAt !== null }));
}
