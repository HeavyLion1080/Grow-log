// Every weighing form starts on the grower's own way of weighing (T80), so a new page can't forget it.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const appDir = join(__dirname, "..");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return name.endsWith(".tsx") ? [path] : [];
  });

it("every page with a weighing form has the grower's default", () => {
  const pages = files(appDir).filter((path) => /[\\/]page\.tsx$/.test(path));
  const withForms = pages.filter((path) =>
    /<(LogEvent|MoveBatch|SeveralForms|SplitBatch|VoidEvent|WeighScreen)\b/.test(readFileSync(path, "utf8")),
  );
  expect(withForms.length).toBeGreaterThanOrEqual(3);
  for (const path of withForms) expect(readFileSync(path, "utf8"), path).toContain("<WeighedAsProvider");
});

it("no form starts on the fixed default by itself", () => {
  const using = files(appDir).filter((path) => readFileSync(path, "utf8").includes("DEFAULT_WEIGHED_AS"));
  expect(using.map((path) => path.split(/[\\/]/).at(-1))).toEqual(["weighed-as-default.tsx"]);
});
