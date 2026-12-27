import { expect, it } from "vitest";
import { handOver, takeStart, type SeveralStart } from "./several-start";

it("hands a start over once (T187)", () => {
  const start: SeveralStart = { kind: "move", batchIds: ["b1"], zoneId: "z", notes: "n" };
  expect(takeStart()).toBeUndefined();
  handOver(start);
  expect(takeStart()).toEqual(start);
  expect(takeStart()).toBeUndefined();
});
