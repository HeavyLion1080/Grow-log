// Shared by the form (browser) and the server action. No server-only imports.

/** Next refuses a request over 1 MB before the action runs, so the file stays under that. */
export const MAX_FILE_BYTES = 900 * 1024;

export function fileError(name: string, size: number): string | undefined {
  if (!/\.xlsx$/i.test(name)) {
    return "Pick an .xlsx file. In Excel or Google Sheets, save or download the sheet as .xlsx first.";
  }
  if (size === 0) return "That file is empty.";
  if (size > MAX_FILE_BYTES) return "That file is too big. A sheet can be up to 900 KB, without pictures.";
  return undefined;
}

export const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Why the sheet can't be imported into an app that isn't empty. */
export function takenMessage(taken: { strains: number; batches: number }): string {
  const has = [
    taken.strains > 0 && counted(taken.strains, "strain", "strains"),
    taken.batches > 0 && counted(taken.batches, "batch", "batches"),
  ].filter(Boolean);
  return `A sheet can only be imported while the app has no strains or batches, so nothing goes in twice. It already has ${has.join(" and ")}.`;
}
