// Which plant was meant by what was said over a photo (T319). Only knows what stands on one table, so
// the room and table are never said, and it never guesses: anything it doesn't understand is no match.

export type Target = { batchId: string; plantId?: string; strain: string; number: number; zone: string; code?: number };

const NUMBERS: Record<string, string> = Object.fromEntries(
  ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"].map((w, i) => [w, String(i)]),
);
// What phones write for a number after a name.
Object.assign(NUMBERS, { won: "1", to: "2", too: "2", for: "4", fore: "4", ate: "8" });
const FILLER = new Set(["number", "pheno", "zone", "spot", "the", "a", "and", "um", "uh", "this", "is", "it", "its", "in", "on", "at", "of"]);

const words = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/\p{M}|['’]/gu, "").replace(/#/g, " number ").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const squeeze = (text: string) => words(text).join("");

/** Takes the words that spell `name` out of the list, however they're spaced. */
function takeOut(list: string[], name: string): string[] | undefined {
  for (let i = 0; i < list.length; i++) {
    for (let j = i, joined = ""; j < list.length && joined.length < name.length; j++) {
      joined += list[j];
      if (joined === name) return [...list.slice(0, i), "|", ...list.slice(j + 1)];
    }
  }
}

/** The one plant or batch on the table that fits everything that was said, or undefined. */
export function matchSpoken(text: string, targets: Target[]): Target | undefined {
  let left = words(text);
  // The longest name first, so "Wild Berry" isn't heard in "Wild Berry Candies".
  const strains = [...new Set(targets.map((t) => t.strain))].sort((a, b) => squeeze(b).length - squeeze(a).length);
  let strain: string | undefined;
  for (const s of strains) {
    const rest = takeOut(left, squeeze(s));
    if (rest) {
      strain = s;
      left = rest;
      break;
    }
  }
  left = left.map((w) => NUMBERS[w] ?? w);
  let code: number | undefined;
  const plantAt = left.indexOf("plant");
  if (plantAt >= 0) {
    if (!/^\d+$/.test(left[plantAt + 1] ?? "")) return undefined;
    code = Number(left[plantAt + 1]);
    left = [...left.slice(0, plantAt), "|", ...left.slice(plantAt + 2)];
  }
  // A zone with a letter, e.g. "a 1", can't be mixed up with a pheno's number, so it's found first.
  const zones = [...new Set(targets.map((t) => t.zone))].sort((a, b) => b.length - a.length);
  const isPlain = (z: string) => /^(zone)?\d+$/.test(squeeze(z));
  let zone: string | undefined;
  for (const z of zones.filter((z) => !isPlain(z))) {
    const rest = takeOut(left, squeeze(z));
    if (rest) {
      zone = z;
      left = rest;
      break;
    }
  }
  const numbers = left.filter((w) => /^\d+$/.test(w)).map(Number);
  if (left.some((w) => w !== "|" && !/^\d+$/.test(w) && !FILLER.has(w))) return undefined;
  const number = numbers.shift();
  if (numbers.length > 0 && zone === undefined) {
    const said = numbers.shift();
    zone = zones.find((z) => isPlain(z) && Number(squeeze(z).replace("zone", "")) === said);
    if (!zone) return undefined;
  }
  if (numbers.length > 0 || (strain ?? number ?? zone ?? code) === undefined) return undefined;
  const fits = targets.filter(
    (t) =>
      (strain === undefined || t.strain === strain) &&
      (number === undefined || t.number === number) &&
      (zone === undefined || t.zone === zone) &&
      (code === undefined || t.code === code),
  );
  // Several plants of one batch, and no plant ID was said: it's that batch's.
  const isOneBatch = fits.length > 1 && fits.every((t) => t.batchId === fits[0].batchId);
  return fits.length === 1 ? fits[0] : isOneBatch ? fits.find((t) => t.plantId === undefined) : undefined;
}

/** Phones give a few ways to write what they heard. Counts only if they don't point to two plants. */
export function matchAny(texts: string[], targets: Target[]): Target | undefined {
  const found = new Set(texts.flatMap((t) => matchSpoken(t, targets) ?? []));
  return found.size === 1 ? [...found][0] : undefined;
}
