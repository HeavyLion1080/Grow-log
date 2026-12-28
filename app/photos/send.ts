import type { DayEvent } from "@/app/batches/day-counter";
import { deviceTimeZone } from "@/app/batches/use-today";
import { orNoAnswer } from "@/app/save-form";
import { savePhoto, startPhoto } from "./actions";
import { longSideFor } from "./photo-rules";
import { drawPhoto } from "./shrink";

export type ToSend = {
  id: string;
  file: Blob;
  batchId: string;
  /** The batch's history, for the size it's kept at. */
  events: DayEvent[];
  day: string;
  caption: string;
  eventId?: string;
  plantId?: string;
};

/** Sends one photo and saves it. Safe to do again: its ID stays the same. Returns why it didn't work. */
export async function sendPhoto({ id, file, batchId, events, day, caption, eventId = "", plantId = "" }: ToSend): Promise<string | undefined> {
  let drawn;
  try {
    drawn = await drawPhoto(file, longSideFor(events, day, deviceTimeZone()));
  } catch {
    return "This browser can't open this photo. Take a screenshot of it, or save it as a JPEG first.";
  }
  const start = await orNoAnswer(() => startPhoto(id, batchId, drawn.photo.size, drawn.small.size), true);
  if (start.error !== undefined) return start.error;
  // Saved by a try whose answer got lost. Saving it again changes nothing, but loads the page's photos.
  const isSaved = "isSaved" in start && start.isSaved;
  if (!isSaved) {
    if (!("url" in start) || !start.url || !start.smallUrl) return "Couldn't send the photo. Please try again.";
    try {
      const put = (url: string, body: Blob) => fetch(url, { method: "PUT", body, headers: { "Content-Type": "image/jpeg" } });
      const answers = await Promise.all([put(start.url, drawn.photo), put(start.smallUrl, drawn.small)]);
      if (!answers.every((a) => a.ok)) return "Couldn't send the photo. Please try again.";
    } catch {
      return "The connection dropped, so this photo wasn't saved.";
    }
  }
  const data = new FormData();
  for (const [name, value] of Object.entries({
    id, batchId, date: day, caption, eventId, plantId, timeZone: deviceTimeZone(), width: String(drawn.width), height: String(drawn.height),
  })) data.set(name, value);
  return (await orNoAnswer(() => savePhoto(data), true)).error;
}
