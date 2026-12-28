import { ASPECT_NAMES, MAX_SCORE_WORDS, type OwnScoreWords, SCORE_ASPECTS, SCORE_STEPS, SCORE_WORDS } from "../../db/see-and-do";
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
  /** What a 1, a 5 and a 10 is, only where the grower changed the app's own words. */
  scoreWords: OwnScoreWords;
};

/** The settings as one text. The form sends them as they were when it opened, like strainValues. */
export const settingsValues = (s: Settings) => JSON.stringify([s.weighedAs, s.archivesMales, s.scanOpensForm, s.homeByRoom, wordBoxes(s.scoreWords)]);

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
  return { weighedAs, archivesMales: formData.get("archivesMales") === "on", scanOpensForm: formData.get("scanOpensForm") === "on", homeByRoom: formData.get("homeByRoom") === "yes", scoreWords };
}
