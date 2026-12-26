// Opening Pop seeds from a link (T180): "Pop seeds of this strain" after adding a seed strain.

/** The strain a `?pop=` link asks for, if it's one Pop seeds lists. Anything else is ignored. */
export function startingPopStrain(strains: { id: string }[], id: string | undefined) {
  return id && strains.some((s) => s.id === id) ? id : undefined;
}

/**
 * The page's query without `pop`, e.g. "?search=gelato", or "" if nothing is left. The link is
 * read once and taken off, so going back to the list or reloading doesn't open the form again.
 */
export function withoutPop(search: string): string {
  const params = new URLSearchParams(search);
  params.delete("pop");
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}
