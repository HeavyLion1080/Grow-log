// A plain file, so server pages can call it too: form-pick.tsx is for the browser.

/** e.g. " (keeper, outside cut)", or "" for none. */
export function phenoMarks(p: { isKeeper: boolean; isOutsideCut: boolean }): string {
  const marks = [p.isKeeper && "keeper", p.isOutsideCut && "outside cut"].filter(Boolean);
  return marks.length > 0 ? ` (${marks.join(", ")})` : "";
}
