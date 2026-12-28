import { describe, expect, test } from "vitest";
import { MALE_ARCHIVE_NOTE } from "../batches/app-reasons";
import { groupNotes, isOtherNote, matchesNote, noteViewQuery, readNoteView, zoneAt, type NoteRow } from "./note-view";

const note = (id: string, more: Partial<NoteRow> = {}): NoteRow => ({
  id,
  kind: "note",
  batchId: `batch-${id}`,
  occurredAt: new Date("2026-12-20T12:00:00Z"),
  isEstimated: false,
  isStageStartEstimated: false,
  text: "Found thrips",
  tagIds: ["pest"],
  isArchived: false,
  isSplit: false,
  label: "Table 1",
  strainId: "gelato",
  strainName: "Gelato",
  breeder: "Some Seeds",
  nicknames: ["Larry Bird"],
  phenoId: "gelato-4",
  phenoNumber: 4,
  ...more,
});
const names = new Map([["pest", "Pest"], ["feed", "Feeding"]]);
const ids = (rows: NoteRow[]) => rows.map((n) => n.id);

describe("matchesNote", () => {
  const matches = (view: Parameters<typeof matchesNote>[1], more = {}) => matchesNote(note("1", more), view, names);
  test("finds words in the text, tags, strain, nickname and label, in any order", () => {
    for (const search of ["thrips", "PEST found", "gelato thrips", "bird pest", "table thrips", "#4", "thrips #4", undefined]) {
      expect(matches({ search }), search).toBe(true);
    }
    for (const search of ["gnats", "thrips gnats", "#40"]) expect(matches({ search }), search).toBe(false);
  });
  test("#4 in a note's text isn't #40", () => {
    expect(matches({ search: "#7" }, { text: "Culled #70" })).toBe(false);
    expect(matches({ search: "#7" }, { text: "Culled #7, stunted" })).toBe(true);
  });
  test("every filter has to fit", () => {
    const more = { roomId: "veg", runId: "winter" };
    expect(matches({ tag: "pest", strain: "gelato", room: "veg", run: "winter" }, more)).toBe(true);
    expect(matches({ tag: "feed" }, more)).toBe(false);
    expect(matches({ room: "flower" }, more)).toBe(false);
    expect(matches({ room: "veg" })).toBe(false);
    expect(matches({ run: "summer" }, more)).toBe(false);
  });
});

describe("groupNotes", () => {
  const group = (rows: NoteRow[], timeZone = "UTC") => groupNotes(rows, timeZone).map((g) => ids(g.notes));
  test("puts the same note on several batches together, newest first", () => {
    const later = new Date("2026-12-21T12:00:00Z");
    expect(group([note("1"), note("2"), note("3", { occurredAt: later })])).toEqual([["3"], ["1", "2"]]);
  });
  test("keeps another text or other tags apart", () => {
    expect(group([note("1"), note("2", { text: "Found gnats" }), note("3", { tagIds: [] })])).toHaveLength(3);
  });
  test("goes by the day on the device, so a late evening note keeps its day", () => {
    const evening = new Date("2026-12-21T04:30:00Z");
    expect(groupNotes([note("1", { occurredAt: evening })], "America/New_York")[0].day).toBe("2026-12-20");
    // Backdated ones are at noon UTC, the same day.
    expect(group([note("1", { occurredAt: evening }), note("2")], "America/New_York")).toHaveLength(1);
  });
});

test("the link keeps what's picked and drops what doesn't exist", () => {
  const known = { tags: [{ value: "pest" }], strains: [{ value: "gelato" }], rooms: [], runs: [] };
  const view = { search: "gnats", tag: "pest", strain: "gelato" };
  expect(readNoteView(new URLSearchParams(noteViewQuery(view)), known)).toMatchObject(view);
  expect(readNoteView(new URLSearchParams("tag=gone&room=x"), known)).toEqual({});
  expect(noteViewQuery({})).toBe("");
});

test("other events are listed with the grower's own notes, and a herm always", () => {
  const listed = (type: string, notes: string | null, own = notes) => isOtherNote({ type, notes }, own);
  expect(listed("harvested", "Cut a bit early")).toBe(true);
  expect(listed("herm", null)).toBe(true);
  expect(listed("harvested", null)).toBe(false);
  // Only how its date was guessed.
  expect(listed("cloned", "Start date unknown.", null)).toBe(false);
  expect(listed("edited", "Label changed")).toBe(false);
  expect(listed("archived", MALE_ARCHIVE_NOTE)).toBe(false);
});

test("a note's zone is where the batch was at the time", () => {
  const history = [
    { id: "a", type: "cloned", zoneId: null },
    { id: "b", type: "moved", zoneId: "veg" },
    { id: "c", type: "note", zoneId: null },
    { id: "d", type: "moved", zoneId: "flower" },
    { id: "e", type: "note", zoneId: null },
  ];
  expect(zoneAt(history, "c")).toBe("veg");
  expect(zoneAt(history, "e")).toBe("flower");
  expect(zoneAt(history, "d")).toBe("flower");
  expect(zoneAt(history, "gone")).toBeUndefined();
  expect(zoneAt(history.slice(2), "c")).toBeUndefined();
});
