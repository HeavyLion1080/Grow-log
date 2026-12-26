// Opening a form on the Batches page from a link: "Pop seeds of this strain" after adding a seed
// strain (`?pop=`, T180), and "Log its clones" after adding a cut (`?cut=`, T215).

/** The strain a `?pop=` link asks for, if it's one Pop seeds lists. Anything else is ignored. */
export function startingPopStrain(strains: { id: string }[], id: string | undefined) {
  return id && strains.some((s) => s.id === id) ? id : undefined;
}

/** The strain and pheno a `?cut=` link asks for, by its pheno, if Add batch lists it. */
export function startingCut(
  strains: { id: string; phenos: { id: string }[] }[],
  phenoId: string | undefined,
): { strainId: string; phenoId: string } | undefined {
  const strain = phenoId && strains.find((s) => s.phenos.some((p) => p.id === phenoId));
  return strain ? { strainId: strain.id, phenoId } : undefined;
}

/**
 * The page's query without `name`, e.g. "?search=gelato", or "" if nothing is left. The link is
 * read once and taken off, so going back to the list or reloading doesn't open the form again.
 */
export function withoutParam(search: string, name: "pop" | "cut"): string {
  const params = new URLSearchParams(search);
  params.delete(name);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}
