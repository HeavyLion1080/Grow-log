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
};

/** The settings as one text. The form sends them as they were when it opened, like strainValues. */
export const settingsValues = (s: Settings) => JSON.stringify([s.weighedAs, s.archivesMales, s.scanOpensForm]);

/** Reads the form, or says what's wrong. */
export function readSettings(formData: FormData): (Settings & { error?: undefined }) | { error: string } {
  const weighedAs = formData.get("weighedAs");
  if (!isWeighedAs(weighedAs)) return { error: "Pick how you usually weigh." };
  return { weighedAs, archivesMales: formData.get("archivesMales") === "on", scanOpensForm: formData.get("scanOpensForm") === "on" };
}
