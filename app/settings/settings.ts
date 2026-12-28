import { ASPECT_NAMES, MAX_SCORE_WORDS, type OwnScoreWords, SCORE_ASPECTS, SCORE_STEPS, SCORE_WORDS } from "../../db/see-and-do";
import { readNumber } from "../rooms/readings";
import { isWeighedAs, type WeighedAs } from "../../db/weighed-as";

// The Settings page's choices (T80, T124). Shared by the form (browser) and the server. No server-only
// imports.

export type Settings = {
  /** What "Weighed as" starts on in every weighing form. */
  weighedAs: WeighedAs;
  /** Marking a pheno male also archives its batches. Off for breeders who keep their males. */
  archivesMales: boolean;
  /** Scanning a plant's code opens its log form at once, instead of its page (T138). */
  scanOpensForm: boolean;
  /** Home opens by room instead of by stage (T225). */
  homeByRoom: boolean;
  /** Today asks for a photo of each flowering batch every week (T32). */
  asksForPhotos: boolean;
  /** The humidity a jar should stay between in the cure (T325). */
  jarLow: number;
  jarHigh: number;
  /** What a 1, a 5 and a 10 is, only where the grower changed the app's own words. */
  scoreWords: OwnScoreWords;
};

/** The settings as one text. The form sends them as they were when it opened, like strainValues. */
export const settingsValues = (s: Settings) => JSON.stringify([s.weighedAs, s.archivesMales, s.scanOpensForm, s.homeByRoom, s.asksForPhotos, s.jarLow, s.jarHigh, wordBoxes(s.scoreWords)]);

/** Every box with words, by name, with what it says now. */
export const wordBoxes = (own: OwnScoreWords): [string, string][] =>
  SCORE_ASPECTS.flatMap((a) => SCORE_STEPS.map((n): [string, string] => [`words-${a}-${n}`, own[a]?.[n] ?? SCORE_WORDS[a][n]]));

/** Reads the form, or says what's wrong. */
export function readSettings(formData: FormData): (Settings & { error?: undefined }) | { error: string } {
  const weighedAs = formData.get("weighedAs");
  if (!isWeighedAs(weighedAs)) return { error: "Pick how you usually weigh." };
  const scoreWords: OwnScoreWords = {};
  for (const a of SCORE_ASPECTS) {
    for (const n of SCORE_STEPS) {
      const words = String(formData.get(`words-${a}-${n}`) ?? "").trim().replace(/\s+/g, " ");
      if (words.length > MAX_SCORE_WORDS) return { error: `The words for ${ASPECT_NAMES[a]} ${n} can't be longer than ${MAX_SCORE_WORDS} characters.` };
      // Emptied goes back to the app's own.
      if (words && words !== SCORE_WORDS[a][n]) scoreWords[a] = { ...scoreWords[a], [n]: words };
    }
  }
  const jarLow = readNumber(String(formData.get("jarLow") ?? ""), "The lowest humidity for a jar", 40, 80, "%", 0);
  if (jarLow.error !== undefined) return { error: jarLow.error };
  const jarHigh = readNumber(String(formData.get("jarHigh") ?? ""), "The highest humidity for a jar", 40, 80, "%", 0);
  if (jarHigh.error !== undefined) return { error: jarHigh.error };
  // Emptied goes back to what most guides say.
  const jar = { jarLow: jarLow.value ?? 55, jarHigh: jarHigh.value ?? 65 };
  if (jar.jarLow >= jar.jarHigh) return { error: "The highest humidity for a jar has to be above the lowest." };
  return { ...jar, weighedAs, archivesMales: formData.get("archivesMales") === "on", scanOpensForm: formData.get("scanOpensForm") === "on", homeByRoom: formData.get("homeByRoom") === "yes", asksForPhotos: formData.get("asksForPhotos") === "on", scoreWords };
}
