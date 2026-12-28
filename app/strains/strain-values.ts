import type { Strain } from "@/db/schema";
import type { TimeColumns } from "./flower-time";

/**
 * Everything the edit form can change, as one text. The form sends it as it was when it opened, so
 * the server can tell if the strain was changed since and refuse to put old values back.
 */
export function strainValues(
  s: Pick<Strain, "name" | "breeder" | "cross" | "origin" | "isAutoflower" | "nicknames" | keyof TimeColumns>,
): string {
  return JSON.stringify([s.name, s.breeder, s.cross, s.origin, s.isAutoflower, s.nicknames, s.flowerDaysMin, s.flowerDaysMax, s.flowerDaysFromSeed]);
}
