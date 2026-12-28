import { expect, it } from "vitest";
import { smokeLists } from "./smoke-due";

const jar = (id: string, days: number, more: { isUntried?: boolean; score?: number } = {}) => ({ id, days, isUntried: true, ...more });
const ids = (list: { id: string }[]) => list.map((d) => d.id).join();

it("asks a week after dry, never tried and best rated first, and folds the rest", () => {
  const { shown, more } = smokeLists([
    jar("fresh", 6), jar("tried", 10, { isUntried: false, score: 9 }), jar("plain", 7), jar("good", 8, { score: 7 }), jar("best", 60, { score: 8 }), jar("old", 61, { score: 10 }),
  ]);
  expect(ids(shown)).toBe("best,good,plain");
  expect(ids(more)).toBe("old,tried");
});
