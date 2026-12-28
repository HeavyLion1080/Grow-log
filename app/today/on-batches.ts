/** A turn's form with an ID for the note each batch gets (T243), for checkTurnOnBatches. */
export function onBatchesForm(formData: FormData, batches: { id: string }[]): FormData {
  formData.set("date", String(formData.get("day")));
  for (const b of batches) formData.append("note", `${b.id}:${crypto.randomUUID()}`);
  return formData;
}
