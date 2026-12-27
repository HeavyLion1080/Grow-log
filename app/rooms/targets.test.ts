import { describe, expect, it } from "vitest";
import type { RoomReading } from "./readings";
import { limitsOf, limitsText, measuresFor, partsOf, readTarget, targetOn, targetText, type Target } from "./targets";

const typed = (values: Record<string, string>) => readTarget((name) => values[name] ?? "");
const target = (fromDay: string, values: Record<string, string> = {}, roomId = "r1"): Target => ({
  id: `${roomId} ${fromDay}`,
  roomId,
  fromDay,
  ...typed(values).values!,
});
const spot = (tempC: number | null, humidity: number | null): Pick<RoomReading, "kind" | "tempC" | "humidity"> => ({ kind: "spot", tempC, humidity });

describe("targetOn", () => {
  const list = [target("2026-12-20"), target("2026-12-01"), target("2026-12-10"), target("2026-12-15", {}, "r2")];
  it("takes the newest one from that day or before, of that room", () => {
    expect(targetOn(list, "r1", "2026-12-19")!.fromDay).toBe("2026-12-10");
    expect(targetOn(list, "r1", "2026-12-20")!.fromDay).toBe("2026-12-20");
    expect(targetOn(list, "r1", "2026-11-30")).toBeUndefined();
    expect(targetOn(list, "r2", "2026-12-31")!.fromDay).toBe("2026-12-15");
  });
});

describe("readTarget", () => {
  it("brings every typed °F back unchanged", () => {
    for (let f = 40; f <= 100; f += 0.1) {
      const text = f.toFixed(1);
      expect(limitsOf(target("2026-12-01", { tempLow: text }), "temp").low).toBe(Number(text));
    }
  });
  it("takes one side, a comma, and VPD with 2 decimals", () => {
    const t = target("2026-12-01", { humidityHigh: "60", vpdLow: "0,85", vpdHigh: "1.25" });
    expect(targetText(t)).toBe("Humidity up to 60% · VPD 0.85–1.25 kPa");
    expect(limitsText("temp", { low: 60 })).toBe("at least 60°F");
  });
  it("can be empty, which means no target", () => {
    expect(targetText(target("2026-12-01"))).toBe("No target");
  });
  it("refuses a low above its high, words and numbers out of range", () => {
    expect(typed({ tempLow: "80", tempHigh: "70" }).error).toBe("The low temp can't be above the high.");
    expect(typed({ vpdLow: "1.234" }).error).toContain("at most 2 decimals");
    expect(typed({ humidityHigh: "101" }).error).toContain("from 0 to 100%");
  });
});

describe("partsOf", () => {
  const t = target("2026-12-01", { tempLow: "72", tempHigh: "82", humidityHigh: "60", dewPointLow: "55", dewPointHigh: "55" });
  it("says which side of the target a reading is on, and nothing right on the limit", () => {
    const off = (tempC: number) => partsOf([{ reading: spot(tempC, null), target: t }], ["temp"])[0].off;
    expect(off(27.78)).toEqual([]); // 82°F
    expect(off(27.83)).toEqual(["above"]); // 82.1°F
    expect(off(22.22)).toEqual([]); // 72°F
    expect(off(20)).toEqual(["below"]);
  });
  it("judges the number that's shown, not a hidden decimal", () => {
    const [part] = partsOf([{ reading: spot(16, 81.1), target: t }], ["dewPoint"]);
    expect(part.text).toBe("55°F");
    expect(part.off).toEqual([]);
  });
  it("joins several readings, and never works out VPD or dew point from a day's low and high", () => {
    const low = { reading: { ...spot(20, 50), kind: "day_low" as const }, target: t };
    const high = { reading: { ...spot(30, 65), kind: "day_high" as const }, target: t };
    expect(partsOf([low, high], ["temp", "humidity", "vpd", "dewPoint"])).toEqual([
      { measure: "temp", text: "68–86°F", off: ["below", "above"] },
      { measure: "humidity", text: "50–65%", off: ["above"] },
    ]);
  });
  it("leaves out what wasn't read", () => {
    expect(partsOf([{ reading: spot(null, 50) }], ["temp", "humidity", "vpd"]).map((p) => p.measure)).toEqual(["humidity"]);
  });
});

it("shows VPD for growing and dew point for drying, and the other one if it has a target", () => {
  expect(measuresFor(false, [undefined])).toEqual(["temp", "humidity", "vpd"]);
  expect(measuresFor(true, [undefined])).toEqual(["temp", "humidity", "dewPoint"]);
  expect(measuresFor(false, [target("2026-12-01", { dewPointHigh: "55" })])).toEqual(["temp", "humidity", "vpd", "dewPoint"]);
});
