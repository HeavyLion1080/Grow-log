import { describe, expect, it } from "vitest";
import { feedingChanges, type Feeding, feedingNow, gallonsText, readReservoir, readWater, waterText } from "./reservoirs";

describe("readReservoir", () => {
  it("takes a name and a size, or no size", () => {
    expect(readReservoir(" Res 1 ", "50")).toEqual({ name: "Res 1", capacityGallons: 50 });
    expect(readReservoir("Res 1", "")).toEqual({ name: "Res 1", capacityGallons: null });
  });
  it("refuses no name and a size that can't be", () => {
    expect(readReservoir(" ", "50")).toEqual({ error: "Reservoir name is required." });
    expect(readReservoir("Res 1", "0")).toEqual({ error: "Size must be from 1 to 5000 gallons." });
    expect(readReservoir("Res 1", "fifty")).toHaveProperty("error");
  });
});

describe("readWater", () => {
  it("takes any of the three", () => {
    expect(readWater("2.4", "5,85", "68")).toEqual({ ec: 2.4, ph: 5.85, waterTempC: 20 });
    expect(readWater("", "5.8", "")).toEqual({ ec: null, ph: 5.8, waterTempC: null });
    expect(readWater("0", "", "")).toEqual({ ec: 0, ph: null, waterTempC: null });
  });
  it("says what to type when the meter shows ppm or µS/cm", () => {
    for (const ec of ["1200", "2400", "20.5"]) expect(readWater(ec, "5.8", "").error).toMatch(/divide by 1000.*500 or 700/);
  });
  it("refuses nothing, words and a pH over 14", () => {
    expect(readWater("", " ", "").error).toBe("Type the EC, pH or water temp.");
    expect(readWater("high", "", "").error).toMatch(/^EC: type a number/);
    expect(readWater("", "58", "").error).toBe("pH must be from 0 to 14.");
  });
});

it("writes the water and the size", () => {
  expect(waterText({ ec: 2.4, ph: 5.8, waterTempC: 20 })).toBe("EC 2.4 · pH 5.8 · 68°F");
  expect(waterText({ ec: 0, ph: null, waterTempC: null })).toBe("EC 0");
  expect([gallonsText(1), gallonsText(1000)]).toEqual(["1 gallon", "1,000 gallons"]);
});

describe("feedingChanges", () => {
  const row = (id: string, tableId: string, reservoirId: string | null, fromDay: string): Feeding => ({ id, tableId, reservoirId, fromDay });
  const saved = [row("a", "t1", "r1", "2026-12-01"), row("b", "t2", "r2", "2026-12-05"), row("c", "t3", "r1", "2026-12-20")];
  const change = (ticked: string[], fromDay: string, changes = saved) =>
    feedingChanges(changes, { reservoirId: "r1", ticked: new Set(ticked), shown: ["t1", "t2", "t3", "t4"], fromDay });

  it("saves only the tables that change", () => {
    expect(change(["t1", "t3"], "2026-12-27")).toEqual({ hide: [], add: [] });
    expect(change(["t1", "t2", "t4"], "2026-12-27")).toEqual({
      hide: [],
      add: [
        { tableId: "t2", reservoirId: "r1" },
        { tableId: "t3", reservoirId: null },
        { tableId: "t4", reservoirId: "r1" },
      ],
    });
  });
  it("replaces what was saved for that same day", () => {
    expect(change(["t1", "t2", "t3"], "2026-12-05")).toEqual({ hide: ["b"], add: [{ tableId: "t2", reservoirId: "r1" }] });
  });
  it("says when a table was put on a reservoir after that day", () => {
    expect(change(["t1", "t2", "t3"], "2026-12-03").tooEarly?.id).toBe("b");
    expect(change(["t1"], "2026-12-10").tooEarly?.id).toBe("c");
    // Taken off later is fine: it goes back on earlier.
    const off = [...saved, row("d", "t1", null, "2026-12-15")];
    expect(change(["t1", "t3"], "2026-12-10", off)).toEqual({ hide: ["d"], add: [] });
  });
  it("only hides a tick that was a mistake", () => {
    expect(change(["t1"], "2026-12-20")).toEqual({ hide: ["c"], add: [] });
  });
  it("goes back to the reservoir before without a new change", () => {
    const moved = [...saved, row("d", "t1", null, "2026-12-15")];
    expect(change(["t1", "t3"], "2026-12-15", moved)).toEqual({ hide: ["d"], add: [] });
  });
  it("leaves a table that isn't shown alone", () => {
    expect(change(["t1", "t3"], "2026-12-27", [...saved, row("e", "hidden", "r1", "2026-12-01")])).toEqual({ hide: [], add: [] });
  });
  it("finds the newest change of each table", () => {
    expect(feedingNow([row("d", "t1", null, "2026-12-15"), ...saved]).get("t1")?.id).toBe("d");
  });
});
