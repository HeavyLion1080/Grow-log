import { describe, expect, it } from "vitest";
import { batchAndPlantCount, batchCount, plantCountLabel, plantTotal } from "./batch-count";

describe("batch and plant counts", () => {
  it("says one or several", () => {
    expect(batchCount(1)).toBe("1 batch");
    expect(batchCount(6)).toBe("6 batches");
    expect(plantCountLabel(1)).toBe("1 plant");
    expect(plantCountLabel(0)).toBe("0 plants");
  });

  it("says both, each with its own plural", () => {
    expect(batchAndPlantCount(6, 48)).toBe("6 batches (48 plants)");
    expect(batchAndPlantCount(1, 1)).toBe("1 batch (1 plant)");
    expect(batchAndPlantCount(1, 8)).toBe("1 batch (8 plants)");
    expect(batchAndPlantCount(2, 1)).toBe("2 batches (1 plant)");
  });

  it("adds up the plants, also for a batch with none left", () => {
    expect(plantTotal([])).toBe(0);
    expect(plantTotal([{ plantCount: 8 }, { plantCount: 0 }, { plantCount: 1 }])).toBe(9);
  });
});
