import { expect, test } from "vitest";
import { startsFolded } from "./add-fold";
import { hasFilter, viewQuery, type BatchView } from "./batch-view";

test("folds the add forms for a filtered link only (T208)", () => {
  expect(startsFolded("?room=r1&group=table")).toBe(true);
  expect(startsFolded("?search=gelato")).toBe(true);
  expect(startsFolded("")).toBe(false);
  expect(startsFolded("?group=stage&sort=stage")).toBe(false);
  expect(startsFolded("?room=")).toBe(false);
});

test("never for a link to pop seeds", () => {
  expect(startsFolded("?pop=s1")).toBe(false);
  expect(startsFolded("?pop=s1&room=r1")).toBe(false);
  expect(startsFolded("?cut=p1&room=r1")).toBe(false);
});

test("agrees with the list on what counts as a filter", () => {
  const views: BatchView[] = [
    { sort: "newest" },
    { sort: "newest", group: "room" },
    { sort: "newest", search: "x" },
    { sort: "newest", strain: "s" },
    { sort: "newest", stage: "Veg" },
    { sort: "newest", room: "r" },
    { sort: "newest", mothers: "only" },
    { sort: "newest", keepers: true },
  ];
  for (const view of views) expect(startsFolded(viewQuery(view))).toBe(hasFilter(view));
});
