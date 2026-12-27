// A typo fixed in one batch's notes, taken over to others that have the same lines (T200). Shared by
// the form (browser) and the server action. No server-only imports.

/** The lines a fix replaced, and what with. */
export type LineChange = { from: string[]; to: string[] };

/** Notes saved before T172 may have Windows line breaks, and spaces at the end aren't a difference. */
const linesOf = (text: string) => (text.trim() ? text.trim().split(/\r?\n/).map((l) => l.trimEnd()) : []);

/**
 * What a fix changed: the lines between the ones that are the same at the start and at the end.
 * Undefined if nothing was replaced or taken off, also when lines were only added, or if the text had
 * those lines twice: then only one of them changed, and another batch could lose its only one.
 */
export function lineChange(before: string, after: string): LineChange | undefined {
  const old = linesOf(before);
  const now = linesOf(after);
  let start = 0;
  while (start < old.length && start < now.length && old[start] === now[start]) start++;
  let end = 0;
  while (end < old.length - start && end < now.length - start && old.at(-1 - end) === now.at(-1 - end)) end++;
  const from = old.slice(start, old.length - end);
  if (from.length === 0 || from.every((l) => l === "")) return undefined;
  const change = { from, to: now.slice(start, now.length - end) };
  return withLineChange(before, change) === undefined ? undefined : change;
}

/** True if two texts say the same, whatever their line breaks. */
export const isSameText = (a: string | null, b: string | null) => linesOf(a ?? "").join("\n") === linesOf(b ?? "").join("\n");

/** The same change on another text, or undefined if it doesn't have those lines exactly once. */
export function withLineChange(text: string, { from, to }: LineChange): string | undefined {
  const lines = linesOf(text);
  const places = lines.flatMap((_, i) => (from.every((l, n) => lines[i + n] === l) ? [i] : []));
  if (places.length !== 1) return undefined;
  return lines.toSpliced(places[0], from.length, ...to).join("\n").trim();
}
