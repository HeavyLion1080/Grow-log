"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { noteTags } from "@/db/schema";
import { isId, readTagName, tagNameError, type Tag } from "./tag-checks";

// The list of tags (T61). The notes themselves are saved in app/batches/actions.ts.

export type TagState = {
  error?: string;
  /** The tag that was saved, or the one that already had that name. */
  tag?: Tag;
};

const GONE = "That tag doesn't exist. Reload the page and try again.";

/**
 * Adds a tag, or returns the one that has the name already, ignoring capitals. A hidden one comes
 * back as it is (`isHidden`), so the form can offer to show it again.
 */
export async function addTag(typed: string): Promise<TagState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const name = readTagName(typed);
  const nameError = tagNameError(name);
  if (nameError) return { error: nameError };
  const id = crypto.randomUUID();
  try {
    const added = await db
      .insert(noteTags)
      .values({ id, name })
      .onConflictDoNothing()
      .returning({ id: noteTags.id });
    if (added.length === 0) {
      const [same] = await db.select().from(noteTags).where(eq(sql`lower(${noteTags.name})`, sql`lower(${name})`));
      if (!same) return { error: "Couldn't add the tag. Please try again." };
      return { tag: { id: same.id, name: same.name, isHidden: same.removedAt !== null } };
    }
  } catch (err) {
    console.error("addTag failed", err);
    return { error: "Couldn't add the tag. Please try again." };
  }
  refresh();
  return { tag: { id, name, isHidden: false } };
}

/** Gives a tag another name, on every note that has it. Refused if it was renamed since (`opened`). */
export async function renameTag(formData: FormData): Promise<TagState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = String(formData.get("tagId") ?? "");
  const name = readTagName(formData.get("name"));
  const nameError = tagNameError(name);
  if (!isId(id)) return { error: GONE };
  if (nameError) return { error: nameError };
  let result: TagState;
  try {
    result = await db.transaction(async (tx): Promise<TagState> => {
      const [tag] = await tx.select().from(noteTags).where(eq(noteTags.id, id)).for("update");
      if (!tag) return { error: GONE };
      if (tag.name !== String(formData.get("opened") ?? "")) {
        return { error: `It was renamed to "${tag.name}" since you opened this form. Nothing was saved.` };
      }
      await tx.update(noteTags).set({ name }).where(eq(noteTags.id, id));
      return { tag: { id, name, isHidden: tag.removedAt !== null } };
    });
  } catch (err) {
    if (isUniqueViolation(err, "note_tags_name_unique")) {
      const [same] = await db.select().from(noteTags).where(eq(sql`lower(${noteTags.name})`, sql`lower(${name})`));
      return {
        error: `There's already a tag named "${same?.name ?? name}"${same?.removedAt ? ". It's hidden, so bring that one back instead" : ""}. Nothing was saved.`,
      };
    }
    console.error("renameTag failed", err);
    return { error: "Couldn't rename the tag. Nothing was saved. Please try again." };
  }
  // Also after a refusal, so the page shows its name now.
  refresh();
  return result;
}

/** Hides a tag, so no new note gets it, or brings it back. Notes that have it keep it. */
export async function setTagHidden(tagId: string, isHidden: boolean): Promise<TagState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const id = String(tagId);
  if (!isId(id)) return { error: GONE };
  let tag: { id: string; name: string } | undefined;
  try {
    [tag] = await db
      .update(noteTags)
      .set({ removedAt: isHidden === true ? new Date() : null })
      .where(eq(noteTags.id, id))
      .returning({ id: noteTags.id, name: noteTags.name });
  } catch (err) {
    console.error("setTagHidden failed", err);
    return { error: `Couldn't ${isHidden ? "hide the tag" : "bring the tag back"}. Please try again.` };
  }
  if (!tag) return { error: GONE };
  refresh();
  return { tag: { ...tag, isHidden: isHidden === true } };
}
