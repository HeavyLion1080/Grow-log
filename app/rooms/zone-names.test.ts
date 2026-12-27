import { expect, it } from "vitest";
import { byLabel, zoneName } from "./zone-names";

it("names a zone with its room and table", () => {
  expect(zoneName("Flower room 1", "Table 2", "A1")).toBe("Flower room 1 · Table 2 · A1");
});

it("puts A2 before A10", () => {
  const labels = ["B1", "A10", "A2", "A1"].map((label) => ({ label }));
  expect(labels.sort(byLabel).map((z) => z.label)).toEqual(["A1", "A2", "A10", "B1"]);
  // One with its own label keeps its spot.
  expect([{ label: "A2" }, { label: "Z", spot: "A1" }].sort(byLabel)[0].label).toBe("Z");
});
