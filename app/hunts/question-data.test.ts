import { expect, it } from "vitest";
import { questionPlants } from "./question-data";

type Args = Parameters<typeof questionPlants>;
const batch = (id: string, stage: string, types: string[]) => ({
  id, stage, phenoId: "p", strainName: "A", phenoNumber: 1, plantCount: 1, isMother: false, isSplitUndone: false,
  history: types.map((type) => ({ type, occurredAt: new Date() })),
});
const isLost = (other: ReturnType<typeof batch>) =>
  questionPlants(
    { batchIds: new Set(["asked"]), skipped: [], skippedOn: new Map() } as unknown as Args[0],
    [batch("asked", "Veg", ["cloned", "to_veg"]), other] as unknown as Args[1],
  )[0].isBackupLost;

it("goes by the stage a batch was archived in, for a lost backup (T322)", () => {
  expect(isLost(batch("b", "Archived", ["cloned", "to_veg", "archived"]))).toBe(true);
  expect(isLost(batch("b", "Archived", ["cloned", "to_veg", "flipped", "harvested", "dry_done", "archived"]))).toBe(false);
});
