import { MAX_EC, MAX_GALLONS, MAX_PH } from "../../db/readings";
import { cToF, fToC, MAX_TEMP_F, MIN_TEMP_F, readNumber } from "../rooms/readings";

// Reservoirs (T20). Plain functions, safe for client components.

export type Water = { ec: number | null; ph: number | null; waterTempC: number | null };
export type WaterReading = Water & { id: string; reservoirId: string; takenAt: Date };
export type Reservoir = { id: string; name: string; capacityGallons: number | null; isHidden: boolean };
/** What feeds a table from a day on: a reservoir, or none (null), e.g. watered by hand. */
export type Feeding = { id: string; tableId: string; reservoirId: string | null; fromDay: string };

/** A reservoir as its form opened, so a save can tell if it was changed since. */
export const reservoirValues = (r: { name: string; capacityGallons: number | null }) => JSON.stringify([r.name, r.capacityGallons]);

export const gallonsText = (gallons: number) => `${gallons.toLocaleString("en-US")} ${gallons === 1 ? "gallon" : "gallons"}`;

/** A name and a size in gallons, as typed. The size can be left empty. */
export function readReservoir(
  name: string,
  gallons: string,
): { name: string; capacityGallons: number | null; error?: undefined } | { error: string } {
  if (!name.trim()) return { error: "Reservoir name is required." };
  const read = readNumber(gallons, "Size", 1, MAX_GALLONS, " gallons");
  return read.error !== undefined ? { error: read.error } : { name: name.trim(), capacityGallons: read.value };
}

/** EC in mS/cm, pH and water temp in °F, as typed. At least one is needed. */
export function readWater(ec: string, ph: string, tempF: string): (Water & { error?: undefined }) | { error: string } {
  // A meter that shows ppm or µS/cm gives a number in the hundreds.
  if (Number(ec.trim().replace(",", ".")) > MAX_EC) {
    return {
      error:
        "Type EC in mS/cm, e.g. 2.4. If your meter shows µS/cm, divide by 1000. If it shows ppm, divide by 500 or 700, whichever your meter uses.",
    };
  }
  const read = {
    ec: readNumber(ec, "EC", 0, MAX_EC, " mS/cm", 2),
    ph: readNumber(ph, "pH", 0, MAX_PH, "", 2),
    temp: readNumber(tempF, "Water temp", MIN_TEMP_F, MAX_TEMP_F, "°F"),
  };
  for (const { error } of Object.values(read)) if (error !== undefined) return { error };
  const [ecValue, phValue, temp] = [read.ec.value ?? null, read.ph.value ?? null, read.temp.value ?? null];
  if (ecValue === null && phValue === null && temp === null) return { error: "Type the EC, pH or water temp." };
  return { ec: ecValue, ph: phValue, waterTempC: temp === null ? null : fToC(temp) };
}

/** "EC 2.4 · pH 5.8 · 68°F" */
export function waterText({ ec, ph, waterTempC }: Water): string {
  return [ec !== null && `EC ${ec}`, ph !== null && `pH ${ph}`, waterTempC !== null && `${cToF(waterTempC)}°F`]
    .filter(Boolean)
    .join(" · ");
}

/** What feeds each table now: its newest change, by table ID. A date can't be in the future. */
export function feedingNow(changes: Feeding[]): Map<string, Feeding> {
  const now = new Map<string, Feeding>();
  for (const c of changes) {
    const other = now.get(c.tableId);
    if (!other || other.fromDay < c.fromDay) now.set(c.tableId, c);
  }
  return now;
}

/**
 * What to save so a reservoir feeds exactly the ticked tables, out of those shown, from a day on:
 * the changes to hide, from that day or later, and the tables that get a new one. A table that was
 * already right is left alone, so its start day stays. `tooEarly` is a table that got a reservoir after
 * that day: saving would lose what it was put on then.
 */
export function feedingChanges(
  changes: Feeding[],
  { reservoirId, ticked, shown, fromDay }: { reservoirId: string; ticked: ReadonlySet<string>; shown: string[]; fromDay: string },
): { hide: string[]; add: { tableId: string; reservoirId: string | null }[]; tooEarly?: Feeding } {
  const now = feedingNow(changes);
  const changed = shown.filter((id) => ticked.has(id) !== (now.get(id)?.reservoirId === reservoirId));
  const isAfter = (c: Feeding) => changed.includes(c.tableId) && c.fromDay >= fromDay;
  const before = feedingNow(changes.filter((c) => !isAfter(c)));
  return {
    tooEarly: changes.find((c) => isAfter(c) && c.fromDay > fromDay && c.reservoirId !== null),
    hide: changes.filter(isAfter).map((c) => c.id),
    add: changed
      .map((tableId) => ({ tableId, reservoirId: ticked.has(tableId) ? reservoirId : null }))
      // Unticked on the day it was ticked by mistake: hiding that is enough.
      .filter((a) => (before.get(a.tableId)?.reservoirId ?? null) !== a.reservoirId),
  };
}
