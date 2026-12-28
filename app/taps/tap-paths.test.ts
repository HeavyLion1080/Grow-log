import { expect, it } from "vitest";
import { buttonCounts, pageName, pageOf, pagePairs, plainLabel, walks, type Tap } from "./tap-paths";

const ID = "3f2a1b4c-0000-4000-8000-00000000000a";
/** "open /batches", "tap Log event" or "save Save", one second apart. "wait" is an hour. */
function said(steps: string[], deviceId = "a"): Tap[] {
  let at = Date.parse("2026-12-28T12:00:00Z");
  let page = "/";
  return steps.flatMap((step): Tap[] => {
    at += step === "wait" ? 3600_000 : 1000;
    if (step === "wait") return [];
    const [kind, ...rest] = step.split(" ");
    if (kind === "open") page = rest[0];
    return [{ deviceId, at: new Date(at), page, kind: kind as Tap["kind"], label: kind === "open" ? null : rest.join(" ") }];
  });
}

it("takes the IDs out of a path", () => {
  expect(pageOf(`/batches/${ID}`)).toBe("/batches/[id]");
  expect(pageOf(`/hunts/${ID}/score`)).toBe("/hunts/[id]/score");
  expect([pageName("/"), pageName("/rooms"), pageName("/batches/[id]"), pageName("/x/y")]).toEqual(["Home", "Rooms", "A batch", "/x/y"]);
});

const log = ["open /", "tap Pages", "tap Batches", "open /batches", "tap A batch", "open /batches/[id]", "tap Log event", "tap Height", "tap box: height", "save Save"];

it("counts a path from Home to a save, and its taps", () => {
  expect(walks(said([...log, ...log]))).toEqual([{ path: "Home, Batches, A batch: Log event", times: 2, taps: 7 }]);
});

it("counts something else done from the same page, but not a second try at Save", () => {
  expect(walks(said([...log, "save Save", "tap Add note", "save Save"])).map((w) => [w.path, w.taps])).toEqual([
    ["Home, Batches, A batch: Log event", 7],
    // The second Save counts as a tap towards it.
    ["A batch: Add note", 3],
  ]);
});

it("leaves out what a button is about", () => {
  expect(["Keep #4", 'Remove "Blue 1"', "Save 12 photos", "14", "Log  event"].map(plainLabel)).toEqual(["Keep", "Remove", "Save", "a button", "Log event"]);
});

it("starts over at Home, after a pause and on another phone", () => {
  expect(walks(said(["open /", "tap Pages", "open /", "tap Add", "save Save"]))).toEqual([{ path: "Home: Add", times: 1, taps: 2 }]);
  expect(walks(said(["open /", "tap Add", "wait", "save Save"]))).toEqual([]);
  expect(walks([...said(["open /", "tap Add"], "a"), ...said(["save Save"], "b")])).toEqual([]);
});

it("finds pages opened right after each other, both ways", () => {
  expect(pagePairs(said(["open /batches", "open /rooms", "open /batches", "open /", "open /notes"]))).toEqual([
    { pages: ["Batches", "Rooms"], times: 2 },
    { pages: ["Batches", "Notes"], times: 1 },
  ]);
});

it("counts buttons, not boxes in a form", () => {
  expect(buttonCounts(said(["open /batches", "tap Filter", "tap Filter", "tap box: date", "save Save"]))).toEqual([
    { page: "Batches", label: "Filter", times: 2 },
    { page: "Batches", label: "Save", times: 1 },
  ]);
});
