"use server";

import { and, eq, isNull, sum } from "drizzle-orm";
import { refresh } from "next/cache";
import { accessError } from "@/app/access/require-access";
import { isStart } from "@/app/batches/batch-status";
import { dayIn, pickedTime } from "@/app/batches/event-time";
import { formatCalendarDay } from "@/app/batches/format-day";
import { MAX_NOTES_LENGTH } from "@/app/batches/limits";
import { readActiveEvents, type Transaction } from "@/app/batches/saved-events";
import { sortBySplit } from "@/app/hunts/save-hunt";
import { isId } from "@/app/notes/tag-checks";
import { db } from "@/db";
import { batches, DEFAULT_USER_ID, photos } from "@/db/schema";
import { MAX_PHOTO_BYTES, MAX_SMALL_BYTES, MAX_TOTAL_BYTES } from "./photo-rules";
import { fileBytes, hasPhotos, photoFile, uploadUrl } from "./storage";

// Photos of a batch (T31). The device asks for two links, sends the photo and its small copy straight
// to storage, then saves the photo here. Its ID comes from the device, so doing any of it again counts once.
// Known and accepted: for 10 minutes the same device could send another file of the same size to its link.

export type StartPhotoState = { error?: string; isSaved?: boolean; url?: string; smallUrl?: string };
export type PhotoState = { error?: string; ok?: boolean };

const NOT_SET_UP = "Photos aren't set up here yet.";
const isSize = (n: number, max: number) => Number.isInteger(n) && n > 0 && n <= max;

/** Links to send one photo and its small copy to. */
export async function startPhoto(id: string, batchId: string, bytes: number, smallBytes: number): Promise<StartPhotoState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!hasPhotos()) return { error: NOT_SET_UP };
  if (!isId(id) || !isId(batchId)) return { error: "That batch doesn't exist." };
  if (!isSize(bytes, MAX_PHOTO_BYTES) || !isSize(smallBytes, MAX_SMALL_BYTES)) return { error: "This photo is too big." };
  try {
    // Never a link to a photo that's already saved, or it could be swapped for another.
    const [saved] = await db.select({ id: photos.id }).from(photos).where(eq(photos.id, id));
    if (saved) return { isSaved: true };
    const [batch] = await db.select({ id: batches.id }).from(batches).where(eq(batches.id, batchId));
    if (!batch) return { error: "That batch doesn't exist." };
    // Removed ones too, since their files stay.
    const [{ total }] = await db.select({ total: sum(photos.bytes) }).from(photos);
    if (Number(total ?? 0) + bytes + smallBytes > MAX_TOTAL_BYTES) {
      return { error: "The free photo storage is full, so no more photos can be added." };
    }
    const [url, smallUrl] = await Promise.all([
      uploadUrl(photoFile(id, false), bytes),
      uploadUrl(photoFile(id, true), smallBytes),
    ]);
    return { url, smallUrl };
  } catch (err) {
    console.error("startPhoto failed", err);
    return { error: "Couldn't send the photo. Please try again." };
  }
}

/** Why a photo of this batch can't be from that day, if it can't. */
async function photoDayError(tx: Transaction, batchId: string, day: string, timeZone: string): Promise<string | undefined> {
  // One made by a split has its start on the batch it came from.
  const start = (await readActiveEvents(tx, batchId)).find((e) => isStart(e.type));
  if (!start || start.isEstimated || day >= dayIn(timeZone, start.occurredAt)) return undefined;
  return `This batch started on ${formatCalendarDay(dayIn(timeZone, start.occurredAt))}, so a photo of it can't be older. Check the day.`;
}

/** Saves a photo whose files were sent. */
export async function savePhoto(formData: FormData): Promise<PhotoState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = (name: string) => String(formData.get(name) ?? "");
  const [id, batchId] = [get("id"), get("batchId")];
  const [width, height] = [Number(get("width")), Number(get("height"))];
  const caption = get("caption").replaceAll("\r\n", "\n").trim();
  const { occurredAt: takenAt, error: dateError } = pickedTime(get("date"), get("timeZone"));
  if (!hasPhotos()) return { error: NOT_SET_UP };
  if (!isId(id) || !isId(batchId)) return { error: "That batch doesn't exist." };
  if (!isSize(width, 20_000) || !isSize(height, 20_000)) return { error: "This photo couldn't be read." };
  if (dateError !== undefined) return { error: dateError };
  if (caption.length > MAX_NOTES_LENGTH) return { error: `Text can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  let result: PhotoState;
  try {
    // Before the lock, since storage can be slow.
    const [bytes, smallBytes] = await Promise.all([fileBytes(photoFile(id, false)), fileBytes(photoFile(id, true))]);
    if (!bytes || !smallBytes) return { error: "The photo didn't arrive. Please try again." };
    result = await db.transaction(async (tx): Promise<PhotoState> => {
      // Waits for a split of this batch, or one being undone, which checks for photos (undoSplit).
      const rows = await tx.select({ id: batches.id, splitEventId: batches.splitEventId }).from(batches).where(eq(batches.id, batchId)).for("update");
      if (rows.length === 0) return { error: "That batch doesn't exist." };
      const { splitUp, listed } = await sortBySplit(tx, rows);
      if (listed.length === 0) return { error: splitUp.size > 0 ? "That batch was split. Add the photo to one of the new batches." : "The split that made that batch was undone." };
      const dayError = await photoDayError(tx, batchId, get("date"), get("timeZone"));
      if (dayError) return { error: dayError };
      await tx
        .insert(photos)
        .values({ id, batchId, takenAt, caption: caption || null, width, height, bytes: bytes + smallBytes, userId: DEFAULT_USER_ID })
        .onConflictDoNothing();
      return { ok: true };
    });
  } catch (err) {
    console.error("savePhoto failed", err);
    return { error: "Couldn't save the photo. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/** Fixes a photo's day or text (T331). The same day keeps its time. */
export async function updatePhoto(formData: FormData): Promise<PhotoState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = (name: string) => String(formData.get(name) ?? "");
  const id = get("id");
  const caption = get("caption").replaceAll("\r\n", "\n").trim();
  const { occurredAt: takenAt, error: dateError } = pickedTime(get("date"), get("timeZone"));
  if (!isId(id)) return { error: "That photo doesn't exist." };
  if (dateError !== undefined) return { error: dateError };
  if (caption.length > MAX_NOTES_LENGTH) return { error: `Text can't be longer than ${MAX_NOTES_LENGTH} characters.` };
  let result: PhotoState;
  try {
    result = await db.transaction(async (tx): Promise<PhotoState> => {
      const [photo] = await tx.select().from(photos).where(eq(photos.id, id)).for("update");
      if (!photo || photo.removedAt) return { error: "This photo was removed, maybe on another device." };
      const now = dayIn(get("timeZone"), photo.takenAt);
      const isSameDay = now === get("date");
      const isChanged = now !== get("openedDate") || (photo.caption ?? "") !== get("openedCaption").replaceAll("\r\n", "\n");
      // Sent again after a lost answer, it says the same as what's saved.
      if (isChanged && !(isSameDay && (photo.caption ?? "") === caption)) {
        return { error: "This photo was changed since you opened it, maybe on another device. Close it and open it again." };
      }
      const dayError = isSameDay ? undefined : await photoDayError(tx, photo.batchId, get("date"), get("timeZone"));
      if (dayError) return { error: dayError };
      await tx.update(photos).set({ caption: caption || null, ...(!isSameDay && { takenAt }) }).where(eq(photos.id, id));
      return { ok: true };
    });
  } catch (err) {
    console.error("updatePhoto failed", err);
    return { error: "Couldn't change the photo. Please try again." };
  }
  if (result.ok) refresh();
  return result;
}

/** Takes a photo off its batch. The row and the file stay, only hidden. */
export async function removePhoto(id: string): Promise<PhotoState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  if (!isId(id)) return { error: "That photo doesn't exist." };
  try {
    await db
      .update(photos)
      .set({ removedAt: new Date(), removedBy: DEFAULT_USER_ID })
      .where(and(eq(photos.id, id), isNull(photos.removedAt)));
  } catch (err) {
    console.error("removePhoto failed", err);
    return { error: "Couldn't remove the photo. Please try again." };
  }
  refresh();
  return { ok: true };
}
