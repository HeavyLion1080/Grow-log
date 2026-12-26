// Every button and link is big enough to tap (T209), so a new one can't come in small.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const appDir = __dirname;
const root = join(appDir, "..");

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return name.endsWith(".tsx") ? [path] : [];
  });
}

/** Each `<Link ...>` or `<a ...>` opening tag, read across lines, with `=>` not ending it. */
function linkTags(text: string): string[] {
  const tags: string[] = [];
  for (const m of text.matchAll(/<(Link|a)\s/g)) {
    let depth = 0;
    let end = m.index;
    for (; end < text.length; end++) {
      const c = text[end];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    tags.push(text.slice(m.index, end + 1));
  }
  return tags;
}

it("gives every link the tap-size class", () => {
  const links = tsxFiles(appDir).flatMap((path) => {
    const name = relative(root, path).replaceAll("\\", "/");
    return linkTags(readFileSync(path, "utf8")).map((tag) => ({ name, tag }));
  });
  expect(links.length).toBeGreaterThanOrEqual(25);
  for (const { name, tag } of links) {
    expect(tag.includes("tapLinkClass"), `${name}: ${tag}`).toBe(true);
  }
});

it("keeps buttons, dropdowns and fold-open rows at least 44 px, and Save at 48", () => {
  const css = readFileSync(join(appDir, "globals.css"), "utf8");
  const base = css.slice(css.indexOf("@layer base"));
  expect(base).toMatch(/button,\s*select,\s*summary\s*\{\s*min-height: 2\.75rem;/);
  expect(base).toMatch(/button\s*\{\s*min-width: 2\.75rem;/);
  expect(base).toMatch(/button:not\(\[type="button"\]\):not\(\[type="reset"\]\)\s*\{\s*min-height: 3rem;/);
});

it("gives checkboxes, radios and text boxes a 44 px area (T213)", () => {
  const css = readFileSync(join(appDir, "globals.css"), "utf8");
  const base = css.slice(css.indexOf("@layer base"));
  expect(base).toMatch(/:not\(\[type="hidden"\]\),\s*textarea\s*\{\s*min-height: 2\.75rem;/);
  expect(base).toMatch(
    /label:has\(> input\[type="checkbox"\]\),\s*label:has\(> input\[type="radio"\]\)\s*\{\s*min-width: 2\.75rem;\s*min-height: 2\.75rem;/,
  );
  // The rule only reaches a box that's right inside its label.
  const loose = tsxFiles(appDir).flatMap((path) =>
    [...readFileSync(path, "utf8").matchAll(/<input[^<]*?type="(checkbox|radio)"/g)]
      .filter((m) => !/<label[^<]*>\s*$/.test(m.input.slice(0, m.index)))
      .map((m) => `${relative(root, path)}: ${m[0]}`),
  );
  expect(loose).toEqual([]);
});
