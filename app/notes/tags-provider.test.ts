// Every note form offers the grower's tags (T61), so a new page can't forget to pass them.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const appDir = join(__dirname, "..");

it("every page with a note form has the tags", () => {
  const pages = readdirSync(appDir, { recursive: true, encoding: "utf8" })
    .filter((name) => /(^|[\\/])page\.tsx$/.test(name))
    .map((name) => ({ name, text: readFileSync(join(appDir, name), "utf8") }))
    .filter((p) => /<(LogEvent|AddNote|VoidEvent|BatchForms|HomeNote|TableView)\b/.test(p.text));
  expect(pages.length).toBeGreaterThanOrEqual(4);
  for (const p of pages) expect(p.text, p.name).toContain("<TagsProvider");
});
