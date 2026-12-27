import { describe, expect, it } from "vitest";
import {
  readingAgeText,
  cToF,
  dayRangeTime,
  dewPointC,
  vpdKpa,
  fToC,
  readDayRange,
  readTakenAt,
  readValues,
} from "./readings";

const at = (iso: string) => new Date(iso);

describe("fToC and cToF", () => {
  it("brings every 1-decimal °F back unchanged", () => {
    for (let tenths = -40; tenths <= 1400; tenths++) {
      const f = tenths / 10;
      expect(cToF(fToC(f))).toBe(f);
    }
  });

  it("converts 60°F", () => {
    expect(fToC(60)).toBe(15.56);
  });
});

describe("readValues", () => {
  it("needs a temp or a humidity", () => {
    expect(readValues("", " ")).toEqual({
      error: "Temp or humidity is needed.",
    });
  });

  it("takes one of them", () => {
    expect(readValues("", "58")).toEqual({ tempC: null, humidity: 58 });
    expect(readValues("60", "")).toEqual({ tempC: 15.56, humidity: null });
  });

  it("takes a comma as the decimal point", () => {
    expect(readValues("", "58,5")).toEqual({ tempC: null, humidity: 58.5 });
  });

  it("refuses more than 1 decimal, words and values out of range", () => {
    expect(readValues("60.25", "").error).toMatch(/1 decimal/);
    expect(readValues("warm", "").error).toMatch(/1 decimal/);
    expect(readValues("", "120").error).toBe(
      "Humidity must be from 0 to 100%.",
    );
    expect(readValues("200", "").error).toBe("Temp must be from -4 to 140°F.");
  });
});

describe("readDayRange", () => {
  const ok = { tempF: "60", humidity: "55" };

  it("takes a low and a high", () => {
    const result = readDayRange(ok, { tempF: "64.5", humidity: "62" });
    expect(result).toEqual({
      low: { tempC: 15.56, humidity: 55 },
      high: { tempC: 18.06, humidity: 62 },
    });
  });

  it("refuses a low above its high", () => {
    expect(readDayRange({ tempF: "70", humidity: "55" }, ok).error).toBe(
      "The low temp can't be above the high.",
    );
  });

  it("needs both or neither of a low and high", () => {
    expect(readDayRange(ok, { tempF: "64", humidity: "" }).error).toBe(
      "Type both the low and the high humidity, or neither.",
    );
  });

  it("names which one is missing", () => {
    expect(readDayRange({ tempF: "", humidity: "" }, ok).error).toBe(
      "Low temp or humidity is needed.",
    );
  });
});

describe("readTakenAt", () => {
  const now = at("2026-12-20T15:00:00Z");

  it("takes a time up to 5 minutes ahead, for a fast device clock", () => {
    expect(readTakenAt("2026-12-20T15:04:00Z", now).error).toBeUndefined();
    expect(readTakenAt("2026-12-20T15:06:00Z", now).error).toBe(
      "The time can't be in the future.",
    );
  });

  it("refuses what isn't a time", () => {
    expect(readTakenAt("", now).error).toBe("Pick a valid date and time.");
    expect(readTakenAt("soon", now).error).toBe("Pick a valid date and time.");
    expect(readTakenAt("0202-12-20T15:00:00Z", now).error).toBe(
      "Check the year.",
    );
  });
});

describe("dayRangeTime", () => {
  it("is noon UTC on the day, and refuses days that don't exist", () => {
    expect(dayRangeTime("2026-12-31")?.toISOString()).toBe(
      "2026-12-31T12:00:00.000Z",
    );
    expect(dayRangeTime("2026-02-30")).toBeUndefined();
  });
});

describe("dewPointC", () => {
  it("is the temp itself at 100% humidity, and lower when it's drier", () => {
    expect(dewPointC(20, 100)).toBeCloseTo(20, 5);
    // 25°C at 50% is about 13.9°C in published dew point tables.
    expect(dewPointC(25, 50)).toBeCloseTo(13.9, 1);
  });
  it("needs both values, and humidity above 0", () => {
    expect(dewPointC(null, 50)).toBeUndefined();
    expect(dewPointC(20, null)).toBeUndefined();
    expect(dewPointC(20, 0)).toBeUndefined();
  });
});

describe("readingAgeText (T175)", () => {
  it("says nothing for today or yesterday", () => {
    expect(readingAgeText("2026-12-22", "2026-12-22")).toBeUndefined();
    expect(readingAgeText("2026-12-21", "2026-12-22")).toBeUndefined();
  });

  it("says how old it is from 2 days back, across a month", () => {
    expect(readingAgeText("2026-12-20", "2026-12-22")).toBe("(2 days ago)");
    expect(readingAgeText("2026-11-28", "2026-12-05")).toBe("(7 days ago)");
  });
});

describe("vpdKpa (T21)", () => {
  it("matches published air VPD tables", () => {
    // 25°C is 3.17 kPa when full, so half full leaves 1.58.
    expect(vpdKpa(25, 50)).toBe(1.58);
    expect(vpdKpa(fToC(78), 55)).toBe(1.47);
    expect(vpdKpa(20, 100)).toBe(0);
  });
  it("needs both values", () => {
    expect(vpdKpa(null, 50)).toBeUndefined();
    expect(vpdKpa(20, null)).toBeUndefined();
  });
});
