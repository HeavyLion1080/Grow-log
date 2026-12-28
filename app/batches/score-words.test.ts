// Every score says what this grower's 1, 5 and 10 are, so a new page can't forget it.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { SCORE_WORDS, withOwnWords } from "../../db/see-and-do";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : name === "page.tsx" ? [path] : [];
  });

it("every page with scores has the grower's own words", () => {
  const withScores = files(join(__dirname, "..")).filter((path) => /<(LogEvent|BatchForms|VoidEvent|ScoreScreen)\b/.test(readFileSync(path, "utf8")));
  expect(withScores.length).toBeGreaterThanOrEqual(3);
  for (const path of withScores) expect(readFileSync(path, "utf8"), path).toContain("<ScoreWordsProvider");
});

it("uses the grower's words, and the app's for the rest", () => {
  const words = withOwnWords({ density: { 10: "like a stone" } });
  expect(words.density).toEqual({ ...SCORE_WORDS.density, 10: "like a stone" });
  expect(words.frost).toEqual(SCORE_WORDS.frost);
});
