import { describe, expect, it } from "vitest";
import type { WaitingItem } from "./today/waiting";
import { warningBoxText, warningLines } from "./warning-lines";

const item = (kind: "training" | "problem", batchId: string): WaitingItem =>
  ({
    kind,
    aspect: null,
    name: kind === "training" ? "Topping" : "Thrips",
    batchId,
    occurredAt: new Date("2026-12-01T12:00:00Z"),
  }) as unknown as WaitingItem;
const now = { today: "2026-12-27", timeZone: "America/New_York" };
const flower = { id: "r1", name: "Flower 1", males: 1, herms: 2 };

describe("Home's warnings (T303)", () => {
  it("lists nothing when there's nothing", () => {
    expect(warningLines({ waiting: [], pollen: [], letGoCount: 0 }, now)).toEqual([]);
  });

  it("counts trainings and problems as a line each, before pollen and mothers", () => {
    const lines = warningLines(
      { waiting: [item("training", "a"), item("training", "b"), item("problem", "a")], pollen: [flower], letGoCount: 1 },
      now,
    );
    expect(lines.map((l) => l.text)).toEqual([
      "1 training on 2 batches waiting for a response",
      "1 problem open",
      "1 male batch and 2 hermed batches in Flower 1, with batches in flower",
      "1 mother of a pheno you no longer keep",
    ]);
    expect(lines.map((l) => l.isRed)).toEqual([true, true, false, false]);
    expect(warningBoxText(lines, [flower])).toBe("4 warnings, pollen in Flower 1");
  });

  it("names one room with pollen, and counts several", () => {
    const rooms = [flower, { ...flower, id: "r2", name: "Flower 2" }];
    const text = (pollen: typeof rooms) => warningBoxText(warningLines({ waiting: [], pollen, letGoCount: 0 }, now), pollen);
    expect(text([flower])).toBe("1 warning, pollen in Flower 1");
    expect(text(rooms)).toBe("2 warnings, pollen in 2 rooms");
    expect(warningBoxText(warningLines({ waiting: [], pollen: [], letGoCount: 2 }, now), [])).toBe("1 warning");
  });
});
