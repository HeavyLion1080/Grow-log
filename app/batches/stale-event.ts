/**
 * A form that's out of date (T154, T178): what it showed changed since it opened, e.g. another
 * device fixed the same event.
 */
export const CHANGED_SINCE =
  "It changed since the form opened, maybe on another device. Close the form and open it again.";

/**
 * Why a picked event isn't among the batch's events that count (T178): it was voided since the
 * form opened, so it was fixed or undone elsewhere, or it was never on that batch.
 */
export function missingEventMessage(wasVoided: boolean): string {
  return wasVoided ? CHANGED_SINCE : "That event isn't on this batch.";
}
