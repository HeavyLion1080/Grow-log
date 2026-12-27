import { MAX_HUMIDITY, MAX_TEMP_C, MAX_VPD, MIN_TEMP_C } from "../../db/readings";
import {
  cToF,
  dewPointC,
  fToC,
  measureText,
  readNumber,
  vpdKpa,
  type Measure,
  type RoomReading,
} from "./readings";

// A room's targets (T86). Plain functions, safe for client components.

/** What a room should be kept at from a day on. Any limit can be left out. */
export type Target = {
  id: string;
  roomId: string;
  /** YYYY-MM-DD */
  fromDay: string;
  tempLowC: number | null;
  tempHighC: number | null;
  humidityLow: number | null;
  humidityHigh: number | null;
  vpdLow: number | null;
  vpdHigh: number | null;
  dewPointLowC: number | null;
  dewPointHighC: number | null;
};
export type Limits = { low?: number; high?: number };
type TargetValues = Omit<Target, "id" | "roomId" | "fromDay">;

export const MEASURES: Measure[] = ["temp", "humidity", "vpd", "dewPoint"];
export const MEASURE_NAMES: Record<Measure, string> = {
  temp: "Temp",
  humidity: "Humidity",
  vpd: "VPD",
  dewPoint: "Dew point",
};

/**
 * The target a room had on a day: the newest one from that day or before. So a new target never
 * changes how older days are judged. Its light schedule (T16) goes the same way.
 */
export function targetOn<T extends { roomId: string; fromDay: string }>(targets: T[], roomId: string, day: string): T | undefined {
  return targets
    .filter((t) => t.roomId === roomId && t.fromDay <= day)
    .reduce<T | undefined>((a, b) => (a && a.fromDay > b.fromDay ? a : b), undefined);
}

/** A target's limits as they're shown and typed: °F, % and kPa. */
export function limitsOf(target: Target | undefined, measure: Measure): Limits {
  if (!target) return {};
  const show = measure === "temp" || measure === "dewPoint" ? cToF : (v: number) => v;
  const [low, high] = {
    temp: [target.tempLowC, target.tempHighC],
    humidity: [target.humidityLow, target.humidityHigh],
    vpd: [target.vpdLow, target.vpdHigh],
    dewPoint: [target.dewPointLowC, target.dewPointHighC],
  }[measure];
  return { low: low === null ? undefined : show(low), high: high === null ? undefined : show(high) };
}

export const hasLimits = ({ low, high }: Limits) => low !== undefined || high !== undefined;

/** "72–82°F", "up to 60%", "at least 1.2 kPa", or empty with no limits. */
export function limitsText(measure: Measure, { low, high }: Limits): string {
  if (low !== undefined && high !== undefined) {
    return low === high ? measureText(measure, low) : `${low}–${measureText(measure, high)}`;
  }
  if (high !== undefined) return `up to ${measureText(measure, high)}`;
  return low === undefined ? "" : `at least ${measureText(measure, low)}`;
}

/** "Temp 72–82°F · Humidity up to 60%", or "No target". */
export function targetText(target: Target): string {
  const parts = MEASURES.map((m) => [m, limitsText(m, limitsOf(target, m))] as const).filter(([, text]) => text);
  return parts.map(([m, text]) => `${MEASURE_NAMES[m]} ${text}`).join(" · ") || "No target";
}

/** A reading's numbers as they're shown. VPD and dew point only from a spot reading with both. */
export function shownValues(reading: Pick<RoomReading, "kind" | "tempC" | "humidity">): Partial<Record<Measure, number>> {
  const { kind, tempC, humidity } = reading;
  // A day's lowest temp and lowest humidity rarely come at the same moment.
  const [vpd, dewPoint] = kind === "spot" ? [vpdKpa(tempC, humidity), dewPointC(tempC, humidity)] : [];
  return {
    temp: tempC === null ? undefined : cToF(tempC),
    humidity: humidity ?? undefined,
    vpd,
    dewPoint: dewPoint === undefined ? undefined : cToF(dewPoint),
  };
}

export type Off = "above" | "below";
/** Which side of the target a shown number is on. A number right on a limit is fine. */
function offBy(value: number, { low, high }: Limits): Off | undefined {
  if (low !== undefined && value < low) return "below";
  if (high !== undefined && value > high) return "above";
  return undefined;
}

/** One measure of some readings, e.g. "72–84°F", and where it was off the target. */
export type Part = { measure: Measure; text: string; off: Off[] };

/**
 * Some readings of one room and day as text parts, in the order of MEASURES. `measures` are the
 * ones to show; those never read are left out.
 */
export function partsOf(
  readings: { reading: Pick<RoomReading, "kind" | "tempC" | "humidity">; target?: Target }[],
  measures: Measure[],
): Part[] {
  return measures.flatMap((measure) => {
    const values = readings.flatMap(({ reading, target }) => {
      const value = shownValues(reading)[measure];
      return value === undefined ? [] : [{ value, off: offBy(value, limitsOf(target, measure)) }];
    });
    if (values.length === 0) return [];
    const numbers = values.map((v) => v.value);
    const [low, high] = [Math.min(...numbers), Math.max(...numbers)];
    return [
      {
        measure,
        text: low === high ? measureText(measure, low) : `${low}–${measureText(measure, high)}`,
        off: (["below", "above"] as const).filter((side) => values.some((v) => v.off === side)),
      },
    ];
  });
}

/**
 * What short lines show: temp and humidity, then dew point for drying and VPD for growing, plus
 * the other one if it has a target, so a mark always has a visible reason.
 */
export function measuresFor(isDrying: boolean, targets: (Target | undefined)[]): Measure[] {
  return MEASURES.filter(
    (m) =>
      m === "temp" ||
      m === "humidity" ||
      m === (isDrying ? "dewPoint" : "vpd") ||
      targets.some((t) => hasLimits(limitsOf(t, m))),
  );
}

/** The targets a form was opened with, so a save from an old form can be refused. */
export function targetsKey(targets: { id: string }[]): string {
  return JSON.stringify(targets.map((t) => t.id).sort());
}

/** The form's 8 boxes, e.g. "tempLow". */
export const limitField = (measure: Measure, side: "low" | "high") => `${measure}${side === "low" ? "Low" : "High"}`;

const LIMITS: Record<Measure, { min: number; max: number; unit: string; decimals: 1 | 2 }> = {
  temp: { min: cToF(MIN_TEMP_C), max: cToF(MAX_TEMP_C), unit: "°F", decimals: 1 },
  humidity: { min: 0, max: MAX_HUMIDITY, unit: "%", decimals: 1 },
  vpd: { min: 0, max: MAX_VPD, unit: " kPa", decimals: 2 },
  dewPoint: { min: cToF(MIN_TEMP_C), max: cToF(MAX_TEMP_C), unit: "°F", decimals: 1 },
};

/** The typed limits. All of them can be empty: that means no target from that day on. */
export function readTarget(
  get: (name: string) => string,
): { values: TargetValues; error?: undefined } | { values?: undefined; error: string } {
  const typed = {} as Record<Measure, [number | null, number | null]>;
  for (const measure of MEASURES) {
    const { min, max, unit, decimals } = LIMITS[measure];
    const name = measure === "vpd" ? "VPD" : MEASURE_NAMES[measure].toLowerCase();
    const low = readNumber(get(limitField(measure, "low")), `Low ${name}`, min, max, unit, decimals);
    if (low.error !== undefined) return { error: low.error };
    const high = readNumber(get(limitField(measure, "high")), `High ${name}`, min, max, unit, decimals);
    if (high.error !== undefined) return { error: high.error };
    if (low.value !== null && high.value !== null && low.value > high.value) {
      return { error: `The low ${name} can't be above the high.` };
    }
    typed[measure] = [low.value, high.value];
  }
  const c = (f: number | null) => (f === null ? null : fToC(f));
  return {
    values: {
      tempLowC: c(typed.temp[0]),
      tempHighC: c(typed.temp[1]),
      humidityLow: typed.humidity[0],
      humidityHigh: typed.humidity[1],
      vpdLow: typed.vpd[0],
      vpdHigh: typed.vpd[1],
      dewPointLowC: c(typed.dewPoint[0]),
      dewPointHighC: c(typed.dewPoint[1]),
    },
  };
}
