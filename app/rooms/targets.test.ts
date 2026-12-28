import { describe, expect, it } from "vitest";
import type { RoomReading } from "./readings";
import { isLit, limitsOf, limitsText, measuresFor, partsOf, readTarget, targetAt, targetOn, targetPresets, targetText, wholeDay, type Target } from "./targets";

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

describe("lights off (T245)", () => {
  const lights = [{ id: "l", roomId: "r1", fromDay: "2026-12-01", hoursOn: 18, onAt: "10:00:00" }];
  const t = { ...target("2026-12-01", { tempLow: "72", tempHigh: "82", nightTempLow: "62", nightTempHigh: "70", vpdLow: "1" }), lights };
  const at = (hour: string, tempC: number, own: Target = t, kind: RoomReading["kind"] = "spot") => {
    const reading = { kind, takenAt: new Date(`2026-12-20T${hour}:00Z`), roomId: "r1", tempC, humidity: 60 };
    const judged = targetAt([own], reading, "UTC");
    return partsOf([{ reading, target: judged }], ["temp", "vpd"]).flatMap((p) => p.off.map((o) => `${p.measure} ${o}`)).join();
  };
  it("knows when the lights are on, over midnight too", () => {
    const on = (clock: string) => isLit(lights[0], clock);
    expect([on("10:00"), on("23:00"), on("03:59"), on("04:00"), on("09:59")]).toEqual([true, true, true, false, false]);
    expect(isLit({ hoursOn: 24 }, "03:00")).toBe(true);
    expect(isLit({ hoursOn: 0 }, "03:00")).toBe(false);
    expect(isLit({ hoursOn: 12, onAt: null }, "03:00")).toBeUndefined();
  });
  it("judges a night reading by the lights-off limits, and leaves VPD alone", () => {
    expect(at("05:00", 18)).toBe(""); // 64.4°F
    expect(at("12:00", 18)).toBe("temp below,vpd below");
    expect(at("05:00", 25)).toBe("temp above"); // 77°F
    expect(at("12:00", 25)).toBe("");
  });
  it("takes either when nobody said when they come on, and for a day's low and high", () => {
    const unknown = { ...t, lights: [] };
    expect(at("12:00", 18, unknown)).toBe("");
    expect(at("12:00", 10, unknown)).toBe("temp below");
    expect(at("12:00", 18, t, "day_low")).toBe("");
    expect(limitsOf(wholeDay(t), "temp")).toEqual({ low: 62, high: 82 });
    // 80.6°F, over the night's limit: on until 4 AM by the old schedule, off by the new one.
    const changed = { ...t, lights: [...lights, { ...lights[0], id: "m", fromDay: "2026-12-20", hoursOn: 12 }] };
    expect(at("02:00", 27, changed)).toBe("");
    expect(at("06:00", 27, changed)).toBe("temp above");
  });
  it("has no limit on a side of the night left empty, and takes humidity", () => {
    const low = { ...t, nightTempHighC: null, nightHumidityHigh: 55 };
    expect(at("05:00", 35, low)).toBe("");
    const reading = { kind: "spot" as const, takenAt: new Date("2026-12-20T05:00:00Z"), roomId: "r1", tempC: 20, humidity: 60 };
    expect(partsOf([{ reading, target: targetAt([low], reading, "UTC") }], ["humidity"])[0].off).toEqual(["above"]);
  });
  it("says both, and checks the night boxes", () => {
    expect(targetText(t)).toBe("Temp 72–82°F · VPD at least 1 kPa · Lights off: temp 62–70°F");
    expect(typed({ nightTempLow: "80", nightTempHigh: "70" }).error).toBe("The low temp with lights off can't be above the high.");
  });
});

it("offers each different target once, the newest first (T247)", () => {
  const list = [target("2026-12-01", { tempLow: "70" }), target("2026-12-10", { tempLow: "72" }), target("2026-12-05", { tempLow: "70" }, "r2"), target("2026-12-12")];
  expect(targetPresets(list, new Map([["r1", "Flower"]])).map((p) => `${p.roomName} ${targetText(p.target)}`)).toEqual(["Flower Temp at least 72°F", "A hidden room Temp at least 70°F"]);
});
