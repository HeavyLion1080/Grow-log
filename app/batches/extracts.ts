import type { EventType } from "../../db/event-types";
import { EXTRACT_FROM, type ExtractFrom } from "../../db/see-and-do";
import type { DryFields } from "./dry";
import { formatGrams, parseWeight } from "./weights";

// Hash and rosin made from a batch (T126): what went in, what came out, and the percent, which is worked
// out and never stored. Hash dries before it's weighed, so what came out can be added later. Like a note,
// also on an archived batch.

export const EXTRACTS = ["washed", "pressed"] as const;
export type Extract = (typeof EXTRACTS)[number];
export function isExtract(type: unknown): type is Extract {
  return EXTRACTS.some((t) => t === type);
}

/** What goes in, and what comes out of it. */
export const MADE: Record<Extract, "hash" | "rosin"> = { washed: "hash", pressed: "rosin" };

type ExtractEvent = {
  type: EventType;
  weightGrams?: number | null;
  outGrams?: number | null;
  aspect?: string | null;
};

/** One decimal, since hash from fresh frozen is only a few percent. */
const percentOf = (made: number, from: number) => `${Math.round((made / from) * 1000) / 10}%`;

const fromName = (e: ExtractEvent) => EXTRACT_FROM[e.type as Extract]?.[e.aspect as ExtractFrom]?.toLowerCase() ?? "";

/** "Washed 1,000 g (35.3 oz) fresh frozen, 40 g (1.41 oz) hash, 4%", or what's missing. */
export function extractTitle(e: ExtractEvent): string | undefined {
  if (!isExtract(e.type) || e.weightGrams == null) return undefined;
  const what = `${e.type === "washed" ? "Washed" : "Pressed"} ${formatGrams(e.weightGrams)} ${fromName(e)}`;
  return e.outGrams == null
    ? `${what}, ${MADE[e.type]} not weighed yet`
    : `${what}, ${formatGrams(e.outGrams)} ${MADE[e.type]}, ${percentOf(e.outGrams, e.weightGrams)}`;
}

/**
 * What came out of each kind of wash and press, added up over the ones that were weighed. Never fresh
 * frozen and dried together: fresh plants are mostly water, so their percent is much lower.
 */
export function extractYields(history: ExtractEvent[]) {
  return EXTRACTS.flatMap((type) =>
    (Object.keys(EXTRACT_FROM[type]) as ExtractFrom[]).flatMap((from) => {
      const weighed = history.filter((e) => e.type === type && e.aspect === from && e.weightGrams != null && e.outGrams != null);
      if (weighed.length === 0) return [];
      const sum = (key: "weightGrams" | "outGrams") => Math.round(weighed.reduce((n, e) => n + e[key]! * 10, 0)) / 10;
      const [grams, made] = [sum("weightGrams"), sum("outGrams")];
      return [{ type, from, name: `${MADE[type] === "hash" ? "Hash" : "Rosin"} from ${EXTRACT_FROM[type][from]!.toLowerCase()}`, grams, made, percent: percentOf(made, grams), times: weighed.length }];
    }),
  );
}

/** Reads the form of a wash or press. */
export function readExtract(type: Extract, get: (name: string) => string): { value: DryFields; error?: undefined } | { value?: undefined; error: string } {
  const from = get("madeFrom");
  if (!Object.hasOwn(EXTRACT_FROM[type], from)) return { error: type === "washed" ? "Pick if it was fresh frozen or dried." : "Pick if it was hash or flower." };
  const weight = parseWeight(get("dryWeight"));
  if (weight.error !== undefined) return { error: weight.error };
  if (weight.grams === null) return { error: "Type how much went in, in grams." };
  const made = parseWeight(get("made"));
  if (made.error !== undefined) return { error: `${type === "washed" ? "Hash" : "Rosin"}: ${made.error}` };
  if (made.grams !== null && made.grams > weight.grams) return { error: "More came out than went in. Check both weights." };
  return { value: { weightGrams: weight.grams, outGrams: made.grams, aspect: from as ExtractFrom } };
}
