import { expect, it } from "vitest";
import { readDetails, sexAge } from "./pheno-details";

const at = (type: "sown" | "flipped", day: string, isEstimated = false) => ({ type, occurredAt: new Date(`${day}T12:00:00Z`), isEstimated, notes: null });

it("says how long after sowing and the flip its sex showed (T226)", () => {
  expect(sexAge("2026-12-09", [[at("sown", "2026-11-01"), at("flipped", "2026-12-01")]], "UTC")).toBe("38 days after it was sown, flower day 9");
  // A clone flipped later says nothing about when the mother showed.
  expect(sexAge("2026-11-20", [[at("sown", "2026-11-01")], [at("flipped", "2026-12-01")]], "UTC")).toBe("19 days after it was sown");
  expect(sexAge("2026-11-20", [[at("sown", "2026-11-01", true)]], "UTC")).toBe("");
});

it("reads the details, and refuses a future day", () => {
  const read = (fields: Record<string, string>) => readDetails((n) => fields[n] ?? "", "2026-12-28");
  expect(read({ tag: " Pack 2 ", source: "" })).toEqual({ tag: "Pack 2", source: null, sourceOn: null, sexSeenOn: null, seedLotId: null });
  expect(read({ sexSeenOn: "2026-12-29" }).error).toBeDefined();
  expect(read({ sourceOn: "x" }).error).toBeDefined();
  expect(read({ tag: "x".repeat(31) }).error).toBeDefined();
});
