// Shared by the forms (browser) and the server actions. No server-only imports.

export const MAX_PHENOS_PER_ADD = 100;

/**
 * The highest pheno number there can be (T92). On a strain not added as a clone, pops go on after
 * the highest number, so a typo like 1700 pushes every later pop up, until it's removed (T159).
 */
export const MAX_PHENO_NUMBER = 9999;

/** A number this far past the next new one is asked about before it's saved. */
export const FAR_ABOVE = 100;

/** Pheno numbers start, start+1, … for `count` phenos, or an error message. */
export function phenoRange(start: number, count: number): number[] | string {
  if (!Number.isInteger(start) || start < 1) {
    return "Starting number must be a whole number of 1 or more.";
  }
  if (!Number.isInteger(count) || count < 1 || count > MAX_PHENOS_PER_ADD) {
    return `Number of phenos must be between 1 and ${MAX_PHENOS_PER_ADD}.`;
  }
  if (start + count - 1 > MAX_PHENO_NUMBER) {
    return `Pheno numbers go up to #${MAX_PHENO_NUMBER}.`;
  }
  return Array.from({ length: count }, (_, i) => start + i);
}

/** Checks one typed pheno number, or says what's wrong. */
export function phenoNumberError(number: number, typed: string): string | undefined {
  if (!Number.isInteger(number) || number < 1) {
    return `Pheno number "${typed}" must be a whole number of 1 or more.`;
  }
  if (number > MAX_PHENO_NUMBER) return `Pheno numbers go up to #${MAX_PHENO_NUMBER}.`;
  return undefined;
}

// After phenoNumbers turns every way of writing a range into "13-22". Each number may have a "#".
const RANGE = /^#?(\d+)-#?(\d+)$/;
const ONE = /^#?(\d+)$/;

/**
 * The pheno numbers in what was typed (T92): a list and ranges, split by commas or spaces, e.g.
 * "1, 7, 17", "13 to 22" or "1-5, 9". Sorted, or an error message.
 */
export function phenoNumbers(text: string): number[] | string {
  const parts = text
    // "13 to 22", "13 - 22" and "13–22" (iPhone's dash) become "13-22", so spaces only split numbers.
    .replace(/\s*(?:-|–|—|\bto\b)\s*/gi, "-")
    .split(/[\s,;]+/)
    .filter(Boolean);
  if (parts.length === 0) return "Type the pheno numbers, e.g. 13 to 22, or 1, 7, 17.";

  const numbers: number[] = [];
  for (const part of parts) {
    const range = RANGE.exec(part);
    const one = ONE.exec(part);
    if (range) {
      const [start, end] = [Number(range[1]), Number(range[2])];
      const error = phenoNumberError(start, String(start)) ?? phenoNumberError(end, String(end));
      if (error) return error;
      if (end < start) return `"${part}" goes down. Write the lower number first.`;
      if (end - start + 1 > MAX_PHENOS_PER_ADD) {
        return `You can add up to ${MAX_PHENOS_PER_ADD} phenos at a time.`;
      }
      for (let n = start; n <= end; n++) numbers.push(n);
    } else if (one) {
      const error = phenoNumberError(Number(one[1]), part);
      if (error) return error;
      numbers.push(Number(one[1]));
    } else {
      return `"${part}" isn't a pheno number. Type e.g. 13 to 22, or 1, 7, 17.`;
    }
    if (numbers.length > MAX_PHENOS_PER_ADD) {
      return `You can add up to ${MAX_PHENOS_PER_ADD} phenos at a time.`;
    }
  }

  const twice = numbers.filter((n, i) => numbers.indexOf(n) !== i);
  if (twice.length > 0) {
    const list = [...new Set(twice)].map((n) => `#${n}`).join(", ");
    return `${list} ${twice.length === 1 ? "is" : "are"} listed twice.`;
  }
  return numbers.toSorted((a, b) => a - b);
}

/** The numbers more than FAR_ABOVE past the `next` new one, to ask about before saving. */
export function farAbove(numbers: number[], next: number): number[] {
  return numbers.filter((n) => n > next + FAR_ABOVE);
}

/** e.g. "#1 to #10", "#3, #7 and #13" or "#1 to #3 and #7". */
export function numberList(numbers: number[]): string {
  const runs: string[] = [];
  const sorted = numbers.toSorted((a, b) => a - b);
  for (let i = 0; i < sorted.length; ) {
    let end = i;
    while (sorted[end + 1] === sorted[end] + 1) end++;
    runs.push(
      end === i
        ? `#${sorted[i]}`
        : end === i + 1
          ? `#${sorted[i]}, #${sorted[end]}`
          : `#${sorted[i]} to #${sorted[end]}`,
    );
    i = end + 1;
  }
  const parts = runs.join(", ").split(", ");
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** Why typed numbers the strain already has are refused. Nothing is saved. */
export function takenError(strainName: string, taken: number[]): string {
  if (taken.length === 1) {
    const n = `#${taken[0]}`;
    return `${strainName} already has ${n}. A new seed is a different plant, so it needs its own number. If this is a cut of ${n}, add a batch on ${strainName} ${n} instead. Nothing was added.`;
  }
  return `${strainName} already has ${numberList(taken)}. A new seed is a different plant, so it needs its own number. If one is a cut of a pheno you have, add a batch on that pheno instead. Nothing was added.`;
}

/** The question before saving numbers far past the next new one, or undefined if there are none. */
export function farWarning(numbers: number[], next: number): string | undefined {
  const far = farAbove(numbers, next);
  if (far.length === 0) return undefined;
  const top = Math.max(...numbers);
  return `${numberList(far)} ${far.length === 1 ? "is" : "are"} far past the next new number, #${next}. Seed pops will go on after #${top} from then on, and a number that has had a batch can't be removed. If ${far.length === 1 ? "it's a cut" : "they're cuts"} you got from someone, tick the box for outside cuts instead. Add ${far.length === 1 ? "it" : "them"} anyway?`;
}
