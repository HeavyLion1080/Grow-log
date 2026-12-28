import { describe, expect, it } from "vitest";
import { dayInFile, fitSize, longSideFor, photoGroups } from "./photo-rules";

const TZ = "America/New_York";
const at = (day: string) => new Date(`${day}T12:00:00Z`);

describe("longSideFor", () => {
  const grown = [
    { type: "cloned" as const, occurredAt: at("2026-09-01") },
    { type: "to_veg" as const, occurredAt: at("2026-09-15") },
    { type: "flipped" as const, occurredAt: at("2026-10-01") },
    { type: "harvested" as const, occurredAt: at("2026-12-01") },
  ];
  it("goes by the stage on the day it was taken", () => {
    const side = (day: string) => longSideFor(grown, day, TZ);
    expect(side("2026-08-01")).toBe(1280);
    expect(side("2026-09-20")).toBe(1280);
    expect(side("2026-10-01")).toBe(1920);
    // Flower day 42, then day 43, the first of week 7.
    expect(side("2026-11-11")).toBe(1920);
    expect(side("2026-11-12")).toBeUndefined();
    expect(side("2026-12-01")).toBeUndefined();
  });
  it("is small again for a plant that went back to veg", () => {
    const events = [...grown, { type: "to_veg" as const, occurredAt: at("2026-12-10") }];
    expect(longSideFor(events, "2026-12-20", TZ)).toBe(1280);
  });
});

describe("fitSize", () => {
  it("shrinks the long side and never enlarges", () => {
    expect(fitSize(4032, 3024, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitSize(3024, 4032, 1280)).toEqual({ width: 960, height: 1280 });
    expect(fitSize(800, 600, 1280)).toEqual({ width: 800, height: 600 });
    expect(fitSize(4032, 3024)).toEqual({ width: 4032, height: 3024 });
  });
  it("keeps a 48 megapixel photo inside what a phone can draw", () => {
    const { width, height } = fitSize(8064, 6048);
    expect(width * height).toBeLessThanOrEqual(16_777_216);
    expect(width / height).toBeCloseTo(4 / 3, 2);
  });
});

it("puts photos of one day and caption together, newest first", () => {
  const photo = (id: string, time: string, caption: string | null, loggedOn?: string) => ({ id, takenAt: new Date(time), caption, width: 1, height: 1, loggedOn });
  const groups = photoGroups(
    [
      photo("b", "2026-12-02T16:00:00Z", "Tops"),
      photo("a", "2026-12-02T15:00:00Z", "Tops"),
      photo("c", "2026-12-02T15:30:00Z", null),
      // 9 PM on Dec 1 in New York.
      photo("d", "2026-12-02T02:00:00Z", "Tops"),
    ],
    TZ,
  );
  expect(groups.map((g) => [g.day, g.caption, g.photos.map((p) => p.id)])).toEqual([
    ["2026-12-02", "Tops", ["a", "b"]],
    ["2026-12-02", null, ["c"]],
    ["2026-12-01", "Tops", ["d"]],
  ]);
});

it("finds the day a camera wrote into the file", () => {
  const file = (text: string) => new TextEncoder().encode(`\u0000Exif${text}\u0000`).buffer;
  expect(dayInFile(file("2026:12:03 18:40:12"))).toBe("2026-12-03");
  expect(dayInFile(file("2026:12:09 08:00:00, 2026:12:03 18:40:12"))).toBe("2026-12-03");
  expect(dayInFile(file("0000:00:00 00:00:00"))).toBeUndefined();
  expect(dayInFile(file("nothing"))).toBeUndefined();
});
