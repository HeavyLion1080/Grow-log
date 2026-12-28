/**
 * A turn's form with an ID for the note each batch gets (T243), for checkTurnOnBatches. `date` is the day it
 * was really done, which can be after the day it was due.
 */
export function onBatchesForm(formData: FormData, batches: { id: string }[], date: string): FormData {
  formData.set("date", date);
  for (const b of batches) formData.append("note", `${b.id}:${crypto.randomUUID()}`);
  return formData;
}
