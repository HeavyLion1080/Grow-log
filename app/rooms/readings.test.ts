import { describe, expect, it } from "vitest";
import { activeEvents, carriedOver } from "../batches/batch-status";
import {
  readingAgeText,
  conditionsText,
  cToF,
  dayRangeTime,
  dewPointC,
  dewPointRange,
  dryConditions,
  dryWindow,
  fToC,
  rangeText,
  readDayRange,
  readTakenAt,
  readValues,
  spotText,
  type HistoryEvent,
  type RoomReading,
} from "./readings";

const tz = "America/New_York";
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

describe("rangeText", () => {
  it("shows one value when low and high match", () => {
    expect(rangeText({ low: 15.56, high: 15.56 }, "temp")).toBe("60°F");
    expect(rangeText({ low: 55, high: 62 }, "humidity")).toBe("55–62%");
  });
});

// Zones: z-flower in the flower room, z-dry1 and z-dry2 in the drying room, z-veg in the veg room.
const zoneRooms = [
  { zoneId: "z-flower", roomId: "flower", roomName: "Flower room" },
  { zoneId: "z-dry1", roomId: "dry", roomName: "Drying room" },
  { zoneId: "z-dry2", roomId: "dry", roomName: "Drying room" },
  { zoneId: "z-veg", roomId: "veg", roomName: "Veg room" },
];

const event = (
  type: HistoryEvent["type"],
  iso: string,
  extra: Partial<HistoryEvent> = {},
): HistoryEvent => ({
  type,
  occurredAt: at(iso),
  zoneId: null,
  ...extra,
});
const move = (iso: string, zoneId: string, isEstimated = false) =>
  event("moved", iso, { zoneId, isEstimated });

let nextId = 0;
const reading = (
  roomId: string,
  iso: string,
  tempC: number | null,
  humidity: number | null,
): RoomReading => ({
  id: `r${nextId++}`,
  roomId,
  takenAt: at(iso),
  kind: "spot",
  tempC,
  humidity,
});

// Harvested Dec 31 in the flower room, moved to the drying room that evening, dry done Jan 8.
const grown = [
  event("sown", "2026-09-01T12:00:00Z"),
  move("2026-09-01T12:00:01Z", "z-flower"),
  event("flowering", "2026-11-01T12:00:00Z"),
  event("harvested", "2026-12-31T15:00:00Z"),
  move("2026-12-31T23:00:00Z", "z-dry1"),
];
const dried = [...grown, event("dry_done", "2027-01-08T17:00:00Z")];
const clock = { today: "2027-01-10", timeZone: tz };

describe("dryConditions", () => {
  it("is undefined before the harvest", () => {
    expect(
      dryConditions(grown.slice(0, 3), zoneRooms, [], clock),
    ).toBeUndefined();
  });

  it("runs from the harvest day to the dry done day", () => {
    const result = dryConditions(dried, zoneRooms, [], clock)!;
    expect(result.startDay).toBe("2026-12-31");
    expect(result.endDay).toBe("2027-01-08");
    expect(result.days).toHaveLength(9);
    expect(result.isDrying).toBe(false);
  });

  it("is as long as the batch's day counts say: dry done day belongs to the next stage", () => {
    expect(dryConditions(dried, zoneRooms, [], clock)!.length).toBe(8);
  });

  it("stops at a split during the dry, and so does what's loaded", () => {
    const split = [...grown, event("split", "2027-01-03T17:00:00Z")];
    const result = dryConditions(split, zoneRooms, [], clock)!;
    expect(result.endDay).toBe("2027-01-03");
    expect(result.isDrying).toBe(false);
    expect(dryWindow(split, at("2027-01-10T00:00:00Z"))!.to.toISOString()).toBe(
      "2027-01-05T05:00:00.000Z",
    );
  });

  it("counts both rooms on the move day, then only the drying room", () => {
    const result = dryConditions(dried, zoneRooms, [], clock)!;
    expect(result.days[0].rooms.map((r) => r.roomName)).toEqual([
      "Flower room",
      "Drying room",
    ]);
    expect(result.days[1].rooms.map((r) => r.roomName)).toEqual([
      "Drying room",
    ]);
    expect(result.rooms.map((r) => r.roomName)).toEqual([
      "Flower room",
      "Drying room",
    ]);
  });

  it("takes the drying room's readings on its days, and no others", () => {
    const readings = [
      reading("dry", "2027-01-02T14:00:00Z", 15.56, 60),
      reading("dry", "2027-01-03T14:00:00Z", 17, 55),
      // Before the batch got there, after dry done, and in a room it wasn't in.
      reading("dry", "2026-12-29T14:00:00Z", 30, 90),
      reading("dry", "2027-01-09T14:00:00Z", 30, 90),
      reading("veg", "2027-01-02T14:00:00Z", 30, 90),
      // The flower room after the batch left it.
      reading("flower", "2027-01-02T14:00:00Z", 30, 90),
    ];
    const result = dryConditions(dried, zoneRooms, readings, clock)!;
    expect(result.temp).toEqual({ low: 15.56, high: 17 });
    expect(result.humidity).toEqual({ low: 55, high: 60 });
    expect(result.daysWithReadings).toBe(2);
  });

  it("goes by the device's calendar day", () => {
    // 11 pm in New York on Jan 8, dry done day, is Jan 9 in UTC.
    const late = reading("dry", "2027-01-09T04:00:00Z", 16, 58);
    const result = dryConditions(dried, zoneRooms, [late], clock)!;
    expect(result.days.at(-1)!.rooms[0].readings).toEqual([late]);
  });

  it("puts a day's low and high on the day they were typed for", () => {
    const low = {
      ...reading("dry", "2027-01-05T12:00:00Z", 15, 52),
      kind: "day_low" as const,
    };
    const result = dryConditions(dried, zoneRooms, [low], clock)!;
    expect(
      result.days.find((d) => d.day === "2027-01-05")!.rooms[0].readings,
    ).toEqual([low]);
  });

  it("has no readings for a room without any", () => {
    const result = dryConditions(dried, zoneRooms, [], clock)!;
    expect(result.daysWithReadings).toBe(0);
    expect(result.temp).toBeUndefined();
  });

  it("counts up to today while still drying", () => {
    const result = dryConditions(grown, zoneRooms, [], {
      today: "2027-01-03",
      timeZone: tz,
    })!;
    expect(result.isDrying).toBe(true);
    expect(result.endDay).toBe("2027-01-03");
    expect(result.days).toHaveLength(4);
    expect(result.length).toBe(4);
  });

  it("stops at an archive before dry done", () => {
    const archived = [...grown, event("archived", "2027-01-02T17:00:00Z")];
    expect(dryConditions(archived, zoneRooms, [], clock)!.endDay).toBe(
      "2027-01-02",
    );
  });

  it("uses the latest harvest after a reveg", () => {
    const revegged = [
      ...grown,
      event("to_veg", "2027-01-02T17:00:00Z"),
      move("2027-01-02T17:00:01Z", "z-veg"),
      event("flowering", "2027-02-01T17:00:00Z"),
      event("harvested", "2027-03-01T17:00:00Z"),
    ];
    const result = dryConditions(revegged, zoneRooms, [], {
      today: "2027-03-02",
      timeZone: tz,
    })!;
    expect(result.startDay).toBe("2027-03-01");
    expect(result.rooms.map((r) => r.roomName)).toEqual(["Veg room"]);
  });

  it("marks the days estimated when the harvest or dry done is a guess", () => {
    const guessed = dried.map((e) =>
      e.type === "harvested" ? { ...e, isEstimated: true } : e,
    );
    expect(dryConditions(guessed, zoneRooms, [], clock)!.isEstimated).toBe(
      true,
    );
    expect(dryConditions(dried, zoneRooms, [], clock)!.isEstimated).toBe(false);
  });

  it("marks a room day estimated when its move is a guess", () => {
    const guessedMove = [
      ...grown.slice(0, 4),
      move("2026-12-31T23:00:00Z", "z-dry1", true),
    ];
    const result = dryConditions(guessedMove, zoneRooms, [], clock)!;
    expect(result.days[1].rooms[0]).toMatchObject({
      roomName: "Drying room",
      isEstimated: true,
    });
    expect(result.days[0].rooms[0]).toMatchObject({
      roomName: "Flower room",
      isEstimated: false,
    });
  });

  it("shows a room once when the batch moves between two of its zones", () => {
    const shuffled = [...dried, move("2027-01-03T12:00:00Z", "z-dry2")];
    const day = dryConditions(shuffled, zoneRooms, [], clock)!.days.find(
      (d) => d.day === "2027-01-03",
    )!;
    expect(day.rooms.map((r) => r.roomName)).toEqual(["Drying room"]);
  });

  it("ignores a voided harvest, as the batch page's history drops it", () => {
    const logged = [
      ...grown
        .slice(0, 3)
        .map((e, i) => ({ ...e, id: `e${i}`, voidsEventId: null })),
      {
        ...event("harvested", "2026-12-31T15:00:00Z"),
        id: "h",
        voidsEventId: null,
      },
      {
        ...event("voided", "2026-12-31T16:00:00Z"),
        id: "v",
        voidsEventId: "h",
      },
    ];
    expect(
      dryConditions(activeEvents(logged), zoneRooms, [], clock),
    ).toBeUndefined();
  });

  it("uses the original's moves for a batch split before its harvest", () => {
    // The original grew in the flower room and was split; the new batch was harvested there.
    const original = [
      ...grown.slice(0, 3),
      event("split", "2026-12-01T12:00:00Z"),
    ];
    const history = [
      ...carriedOver(original),
      event("harvested", "2026-12-31T15:00:00Z"),
    ];
    const result = dryConditions(history, zoneRooms, [], {
      today: "2027-01-01",
      timeZone: tz,
    })!;
    expect(result.rooms.map((r) => r.roomName)).toEqual(["Flower room"]);
  });

  it("has no room on a day before any move", () => {
    const neverMoved = [
      event("cloned", "2026-10-01T12:00:00Z"),
      event("harvested", "2026-12-31T15:00:00Z"),
    ];
    const result = dryConditions(neverMoved, zoneRooms, [], {
      today: "2026-12-31",
      timeZone: tz,
    })!;
    expect(result.days[0].rooms).toEqual([]);
    expect(result.rooms).toEqual([]);
  });
});

describe("dryWindow", () => {
  it("covers the dry with a day and a half on each side, and every zone the batch moved to", () => {
    const window = dryWindow(dried, at("2027-01-10T00:00:00Z"))!;
    expect(window.zoneIds).toEqual(["z-flower", "z-dry1"]);
    expect(window.from.toISOString()).toBe("2026-12-30T03:00:00.000Z");
    expect(window.to.toISOString()).toBe("2027-01-10T05:00:00.000Z");
  });

  it("runs to now while drying, and is undefined before the harvest", () => {
    const now = at("2027-01-03T00:00:00Z");
    expect(dryWindow(grown, now)!.to.toISOString()).toBe(
      "2027-01-04T12:00:00.000Z",
    );
    expect(dryWindow(grown.slice(0, 3), now)).toBeUndefined();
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
  it("shows on a spot reading in °F, only when it has both", () => {
    expect(spotText({ tempC: fToC(64.2), humidity: 58 })).toBe("64.2°F · 58% · dew point 49.1°F");
    expect(spotText({ tempC: fToC(64.2), humidity: null })).toBe("64.2°F");
  });
});

describe("dew point of a dry (T151)", () => {
  const spot = (tempC: number | null, humidity: number | null) => ({ kind: "spot" as const, tempC, humidity });
  const low = { kind: "day_low" as const, tempC: 15, humidity: 50 };
  const high = { kind: "day_high" as const, tempC: 20, humidity: 65 };

  it("comes from spot readings with both values, never a day's low and high", () => {
    expect(dewPointRange([low, high])).toBeUndefined();
    expect(dewPointRange([spot(20, null), spot(null, 50), spot(20, 0)])).toBeUndefined();
    const range = dewPointRange([low, spot(20, 100), high, spot(25, 50)])!;
    expect(range.low).toBeCloseTo(13.9, 1);
    expect(range.high).toBeCloseTo(20, 5);
  });

  it("is shown with a room day's ranges, as one value when there's one reading", () => {
    expect(conditionsText([spot(fToC(64.2), 58)])).toBe("64.2°F, 58%, dew point 49.1°F");
    expect(conditionsText([low, high])).toBe("59–68°F, 50–65%");
    expect(conditionsText([low, high, spot(fToC(64.2), 58)])).toBe(
      "59–68°F, 50–65%, dew point 49.1°F",
    );
  });

  it("is on a dried batch with spot readings, and not on one with only daily lows and highs", () => {
    const spots = [
      reading("dry", "2027-01-02T14:00:00Z", 15.56, 60),
      reading("dry", "2027-01-03T14:00:00Z", 17, 55),
    ];
    const withSpots = dryConditions(dried, zoneRooms, spots, clock)!;
    const points = [dewPointC(15.56, 60)!, dewPointC(17, 55)!];
    expect(withSpots.dewPoint).toEqual({ low: Math.min(...points), high: Math.max(...points) });

    const daily = spots.map((r, i) => ({ ...r, kind: i === 0 ? "day_low" : "day_high" }) as RoomReading);
    const withDaily = dryConditions(dried, zoneRooms, daily, clock)!;
    expect(withDaily.temp).toBeDefined();
    expect(withDaily.dewPoint).toBeUndefined();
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
