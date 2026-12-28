import { describe, expect, it } from "vitest";
import { activeEvents, carriedOver } from "../batches/batch-status";
import { conditionsWindow, stageConditions, type HistoryEvent } from "./conditions";
import type { RoomReading } from "./readings";
import type { Target } from "./targets";

const tz = "America/New_York";
const at = (iso: string) => new Date(iso);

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
  notes: null,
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

const textOf = (parts: { text: string }[]) => parts.map((p) => p.text);
const dryOf = (...args: Parameters<typeof stageConditions>) =>
  stageConditions(...args).findLast((s) => s.stages[0] === "Drying");


describe("the dry", () => {
  it("is undefined before the harvest", () => {
    expect(
      dryOf(grown.slice(0, 3), zoneRooms, [], clock),
    ).toBeUndefined();
  });

  it("runs from the harvest day to the dry done day", () => {
    const result = dryOf(dried, zoneRooms, [], clock)!;
    expect(result.startDay).toBe("2026-12-31");
    expect(result.endDay).toBe("2027-01-08");
    expect(result.days).toHaveLength(9);
    expect(result.isCurrent).toBe(false);
  });

  it("is as long as the batch's day counts say: dry done day belongs to the next stage", () => {
    expect(dryOf(dried, zoneRooms, [], clock)!.length).toBe(8);
  });

  it("stops at a split during the dry, and so does what's loaded", () => {
    const split = [...grown, event("split", "2027-01-03T17:00:00Z")];
    const result = dryOf(split, zoneRooms, [], clock)!;
    expect(result.endDay).toBe("2027-01-03");
    expect(result.isCurrent).toBe(false);
  });

  it("counts both rooms on the move day, then only the drying room", () => {
    const result = dryOf(dried, zoneRooms, [], clock)!;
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
    const result = dryOf(dried, zoneRooms, readings, clock)!;
    expect(textOf(result.parts).slice(0, 2)).toEqual(["60–62.6°F", "55–60%"]);
    expect(result.daysWithReadings).toBe(2);
  });

  it("goes by the device's calendar day", () => {
    // 11 pm in New York on Jan 8, dry done day, is Jan 9 in UTC.
    const late = reading("dry", "2027-01-09T04:00:00Z", 16, 58);
    const result = dryOf(dried, zoneRooms, [late], clock)!;
    expect(result.days.at(-1)!.rooms[0].readings).toEqual([late]);
  });

  it("puts a day's low and high on the day they were typed for", () => {
    const low = {
      ...reading("dry", "2027-01-05T12:00:00Z", 15, 52),
      kind: "day_low" as const,
    };
    const result = dryOf(dried, zoneRooms, [low], clock)!;
    expect(
      result.days.find((d) => d.day === "2027-01-05")!.rooms[0].readings,
    ).toEqual([low]);
  });

  it("has no readings for a room without any", () => {
    const result = dryOf(dried, zoneRooms, [], clock)!;
    expect(result.daysWithReadings).toBe(0);
    expect(result.parts).toEqual([]);
  });

  it("counts up to today while still drying", () => {
    const result = dryOf(grown, zoneRooms, [], {
      today: "2027-01-03",
      timeZone: tz,
    })!;
    expect(result.isCurrent).toBe(true);
    expect(result.endDay).toBe("2027-01-03");
    expect(result.days).toHaveLength(4);
    expect(result.length).toBe(4);
  });

  it("stops at an archive before dry done", () => {
    const archived = [...grown, event("archived", "2027-01-02T17:00:00Z")];
    expect(dryOf(archived, zoneRooms, [], clock)!.endDay).toBe(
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
    const result = dryOf(revegged, zoneRooms, [], {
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
    expect(dryOf(guessed, zoneRooms, [], clock)!.isEstimated).toBe(
      true,
    );
    expect(dryOf(dried, zoneRooms, [], clock)!.isEstimated).toBe(false);
  });

  it("marks a room day estimated when its move is a guess", () => {
    const guessedMove = [
      ...grown.slice(0, 4),
      move("2026-12-31T23:00:00Z", "z-dry1", true),
    ];
    const result = dryOf(guessedMove, zoneRooms, [], clock)!;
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
    const day = dryOf(shuffled, zoneRooms, [], clock)!.days.find(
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
      dryOf(activeEvents(logged), zoneRooms, [], clock),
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
    const result = dryOf(history, zoneRooms, [], {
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
    const result = dryOf(neverMoved, zoneRooms, [], {
      today: "2026-12-31",
      timeZone: tz,
    })!;
    expect(result.days[0].rooms).toEqual([]);
    expect(result.rooms).toEqual([]);
  });
});

describe("every stage (T22)", () => {
  // Cloned and rooted in the veg room, flipped Nov 1 and moved to the flower room that day.
  const run = [
    event("cloned", "2026-10-01T16:00:00Z"),
    move("2026-10-01T16:00:01Z", "z-veg"),
    event("to_veg", "2026-10-11T16:00:00Z"),
    event("flipped", "2026-11-01T16:00:00Z"),
    move("2026-11-01T17:00:00Z", "z-flower"),
    event("harvested", "2026-12-31T15:00:00Z"),
    move("2026-12-31T15:00:00Z", "z-dry1"),
  ];
  const names = (list: ReturnType<typeof stageConditions>) => list.map((s) => s.stages.join("+"));

  it("shows veg readings from the veg room, then flower readings from the flower room", () => {
    const readings = [
      reading("veg", "2026-10-20T16:00:00Z", 25, 60),
      reading("flower", "2026-10-20T16:00:00Z", 10, 10),
      reading("flower", "2026-11-20T16:00:00Z", 24, 50),
      reading("veg", "2026-11-20T16:00:00Z", 10, 10),
    ];
    const list = stageConditions(run, zoneRooms, readings, clock);
    expect(names(list)).toEqual(["Clone", "Veg", "Flower", "Drying"]);
    expect(textOf(list[0].parts)).toEqual([]);
    expect(textOf(list[1].parts)).toEqual(["77°F", "60%", "1.26 kPa"]);
    expect(textOf(list[2].parts)).toEqual(["75.2°F", "50%", "1.49 kPa"]);
  });

  it("gives the day of a flip to flower only, with both rooms on it", () => {
    const flipDay = reading("veg", "2026-11-01T14:00:00Z", 25, 60);
    const [, veg, flower] = stageConditions(run, zoneRooms, [flipDay], clock);
    expect(veg.days.at(-1)!.day).toBe("2026-10-31");
    expect(veg.days).toHaveLength(veg.length!);
    expect(flower.days[0]).toMatchObject({ day: "2026-11-01", rooms: [{ roomName: "Veg room" }, { roomName: "Flower room" }] });
    expect([veg.daysWithReadings, flower.daysWithReadings]).toEqual([0, 1]);
  });

  it("keeps two flowers apart after a reveg", () => {
    const again = [...run.slice(0, 5), event("to_veg", "2026-12-01T16:00:00Z"), event("flipped", "2027-01-01T16:00:00Z")];
    expect(names(stageConditions(again, zoneRooms, [], clock))).toEqual(["Clone", "Veg", "Flower", "Veg", "Flower"]);
  });

  it("joins a stage that was never logged to the one before it, and says when a start isn't known", () => {
    const guessed = [
      event("cloned", "2026-11-01T15:00:00Z", { isEstimated: true, notes: "Start date unknown." }),
      event("flipped", "2026-11-01T16:00:00Z"),
    ];
    const [first, flower] = stageConditions(guessed, zoneRooms, [], clock);
    expect(first).toMatchObject({ stages: ["Clone", "Veg"], startDay: undefined, length: undefined, rooms: [] });
    expect(flower.startDay).toBe("2026-11-01");
  });

  it("has no days for a stand-in start on the day of the next stage, and one move after it", () => {
    const added = [
      event("cloned", "2026-11-01T15:00:00Z", { isEstimated: true, notes: "Start date unknown." }),
      event("to_veg", "2026-11-01T15:00:01Z"),
      move("2026-11-01T15:00:02Z", "z-veg"),
    ];
    const [clone, veg] = stageConditions(added, zoneRooms, [], clock);
    expect(clone).toMatchObject({ stages: ["Clone"], days: [], length: undefined });
    expect(veg.rooms.map((r) => r.roomName)).toEqual(["Veg room"]);
  });

  it("stops at an archive, and at a split on the original", () => {
    for (const type of ["archived", "split"] as const) {
      const list = stageConditions([...run.slice(0, 5), event(type, "2026-11-10T16:00:00Z")], zoneRooms, [], clock);
      expect(list.at(-1)).toMatchObject({ stages: ["Flower"], endDay: "2026-11-10", isCurrent: false });
      expect(list.at(-1)!.days.at(-1)!.day).toBe("2026-11-10");
    }
  });

  it("judges each day by the target the room had then, in a tent used for flower and drying", () => {
    const tent = [event("sown", "2026-12-01T16:00:00Z"), move("2026-12-01T16:00:01Z", "z-flower"), event("flowering", "2026-12-05T16:00:00Z"), event("harvested", "2026-12-20T16:00:00Z")];
    const readings = ["2026-12-10", "2026-12-25"].map((d) => reading("flower", `${d}T17:00:00Z`, 26, 60));
    const target = (id: string, fromDay: string, tempHighC: number): Target => ({ id, roomId: "flower", fromDay, tempHighC, tempLowC: null, humidityLow: null, humidityHigh: null, vpdLow: null, vpdHigh: null, dewPointLowC: null, dewPointHighC: null, nightTempLowC: null, nightTempHighC: null, nightHumidityLow: null, nightHumidityHigh: null });
    const [, flower, dry] = stageConditions(tent, zoneRooms, readings, clock, [target("a", "2026-12-01", 28), target("b", "2026-12-20", 17)]);
    expect(flower.daysOff).toBe(0);
    expect(dry.daysOff).toBe(1);
    expect(dry.parts[0]).toEqual({ measure: "temp", text: "78.8°F", off: ["above"] });
  });

  it("shows dew point for the dry and VPD for the rest", () => {
    const both = [reading("flower", "2026-11-20T16:00:00Z", 24, 50), reading("dry", "2027-01-03T16:00:00Z", 16, 60)];
    const [, , flower, dry] = stageConditions(run, zoneRooms, both, clock);
    expect(flower.parts.map((p) => p.measure)).toEqual(["temp", "humidity", "vpd"]);
    expect(dry.parts.map((p) => p.measure)).toEqual(["temp", "humidity", "dewPoint"]);
  });
});

describe("conditionsWindow", () => {
  const now = at("2027-01-10T00:00:00Z");
  it("covers the first stage to the last with a day and a half on each side, and every zone", () => {
    const window = conditionsWindow(dried, now)!;
    expect(window.zoneIds).toEqual(["z-flower", "z-dry1"]);
    expect(window.from.toISOString()).toBe("2026-08-31T00:00:00.000Z");
    expect(window.to.toISOString()).toBe("2027-01-10T05:00:00.000Z");
  });
  it("runs to now while it's growing, and is undefined with no stage", () => {
    expect(conditionsWindow(grown, now)!.to.toISOString()).toBe("2027-01-11T12:00:00.000Z");
    expect(conditionsWindow([], now)).toBeUndefined();
  });
});
