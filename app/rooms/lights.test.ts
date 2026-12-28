import { describe, expect, it } from "vitest";
import { arrivedIn, flipQuestion, lightsNow, lightText, lightTimes, readHoursOn, readOnAt, type LightChange, type RoomBatch } from "./lights";

const change = (fromDay: string, hoursOn: number, roomId = "r1"): LightChange => ({ id: `${roomId}${fromDay}`, roomId, fromDay, hoursOn });
const at = (day: string) => new Date(`${day}T12:00:00Z`);
const clock = { today: "2026-12-27", timeZone: "UTC" };

describe("lightsNow", () => {
  it("is the newest change up to today, counted from the first with the same hours", () => {
    const lights = [change("2026-12-20", 12), change("2026-12-10", 12), change("2026-12-01", 18), change("2026-11-01", 12), change("2026-12-25", 24, "r2")];
    expect(lightsNow(lights, "r1", "2026-12-27")).toEqual({ hoursOn: 12, since: "2026-12-10" });
    expect(lightsNow(lights, "r1", "2026-12-09")).toEqual({ hoursOn: 18, since: "2026-12-01" });
    expect(lightsNow(lights, "r1", "2026-10-01")).toBeUndefined();
  });
});

it("reads whole and half hours only", () => {
  expect(["12", "12.5", "12,5", "0", "24"].map((t) => readHoursOn(t).value)).toEqual([12, 12.5, 12.5, 0, 24]);
  for (const bad of ["", " ", "x", "25", "-1", "12.3"]) expect(readHoursOn(bad).error, bad).toBeTruthy();
  expect([18, 12.5, 0].map(lightText)).toEqual(["18/6", "12.5/11.5", "0/24"]);
});

describe("flipQuestion", () => {
  const batch = (more: Partial<RoomBatch> = {}): RoomBatch => ({
    stage: "Flower", isAutoflower: false, isMother: false, plantCount: 4, stageStartedAt: at("2026-12-20"), arrivedAt: at("2026-12-01"), ...more,
  });
  const ask = (lights: LightChange[], ...batches: RoomBatch[]) => flipQuestion(lights, "r1", batches, clock);

  it("asks when today's schedule isn't known or is too long, for the newest flip", () => {
    expect(ask([], batch(), batch({ stageStartedAt: at("2026-12-22") }), batch({ stage: "Veg" }), batch({ stage: "Veg", isMother: true }))).toEqual({ flipped: 2, day: "2026-12-22", inVeg: 1, mothers: 1 });
    expect(ask([change("2026-12-01", 18)], batch())?.day).toBe("2026-12-20");
  });
  it("goes by today, so a 12/12 logged late ends it", () => {
    expect(ask([change("2026-12-27", 12)], batch({ stageStartedAt: at("2026-11-10") }))).toBeUndefined();
    expect(ask([change("2026-12-01", 13)], batch())).toBeUndefined();
  });
  it("offers today if they came in after the flip", () => {
    expect(ask([], batch({ arrivedAt: at("2026-12-22") }))?.day).toBe("2026-12-27");
    // One flipped here and one that came in later: the day this room is known to have flipped.
    expect(ask([], batch(), batch({ stageStartedAt: at("2026-12-22"), arrivedAt: at("2026-12-24") }))?.day).toBe("2026-12-20");
  });
  it("never offers a day before the change it's on, which would end it right there", () => {
    expect(ask([change("2026-12-22", 18)], batch())?.day).toBe("2026-12-22");
  });
  it("never asks for autoflowers, veg or an empty batch", () => {
    expect(ask([], batch({ isAutoflower: true }), batch({ stage: "Veg" }), batch({ isMother: true }), batch({ plantCount: 0 }))).toBeUndefined();
  });
});

it("a stay starts at the first of the last moves in this room", () => {
  const move = (day: string, zoneId: string) => ({ type: "moved", zoneId, occurredAt: at(day) });
  const zones = new Set(["a", "b"]);
  expect(arrivedIn([move("2026-12-01", "a"), move("2026-12-05", "x"), move("2026-12-10", "a"), move("2026-12-12", "b")], zones)).toEqual(at("2026-12-10"));
  expect(arrivedIn([move("2026-12-01", "a"), move("2026-12-05", "x")], zones)).toBeUndefined();
});

describe("when they come on (T245)", () => {
  it("says from when to when, over midnight too", () => {
    expect(lightTimes({ hoursOn: 18, onAt: "10:30:00" })).toBe("on 10:30 AM to 4:30 AM");
    expect(lightTimes({ hoursOn: 12, onAt: "00:00" })).toBe("on 12:00 AM to 12:00 PM");
    expect(lightTimes({ hoursOn: 12, onAt: null })).toBeUndefined();
  });
  it("is optional, and dropped for lights always on or off", () => {
    expect(readOnAt("06:00", 12).value).toBe("06:00");
    expect(readOnAt("", 12).value).toBeNull();
    expect(readOnAt("06:00", 24).value).toBeNull();
    expect(readOnAt("6 am", 12).error).toBeTruthy();
  });
});
