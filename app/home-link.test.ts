// Every page but home and unlock has a Home button (T76), so a new page can't leave it out.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const appDir = __dirname;
const root = join(appDir, "..");
const NO_HOME = new Set(["app/page.tsx", "app/unlock/page.tsx"]);

function pageFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pageFiles(path);
    return ["page.tsx", "not-found.tsx", "error.tsx"].includes(name) ? [path] : [];
  });
}

it("puts the Home button on every page but home and unlock", () => {
  const pages = pageFiles(appDir)
    .map((path) => ({
      name: relative(root, path).replaceAll("\\", "/"),
      text: readFileSync(path, "utf8"),
    }))
    .filter((p) => !NO_HOME.has(p.name));
  expect(pages.length).toBeGreaterThanOrEqual(6);
  for (const p of pages) {
    expect(/<(HomeLink|HomeAndBack)\b/.test(p.text), p.name).toBe(true);
  }
});
