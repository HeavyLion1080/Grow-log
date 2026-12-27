import type { Decision } from "@/db/pheno-decisions";
import type { PhenoSex } from "@/db/pheno-sex";

// A plain file, so server pages can call it too: form-pick.tsx is for the browser.

/** e.g. " (keeper, outside cut)" or " (male)", or "" for none. */
export function phenoMarks(p: {
  status: Decision;
  isOutsideCut: boolean;
  sex: PhenoSex | null;
}): string {
  const marks = [p.status !== "undecided" && p.status, p.isOutsideCut && "outside cut", p.sex].filter(Boolean);
  return marks.length > 0 ? ` (${marks.join(", ")})` : "";
}
