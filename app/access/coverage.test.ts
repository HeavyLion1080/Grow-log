// Every save and every page checks the lock (T74), so a new one can't forget it. A server action
// can be posted to any path, so the proxy alone doesn't protect it.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const root = join(__dirname, "..", "..");
// The one action that must work while locked: it's how a device unlocks.
const NO_CHECK = new Set(["app/unlock/actions.ts:unlock"]);

// The whole repo but installed packages, build output and migrations, so a server file can't hide.
const SKIP = new Set(["node_modules", ".next", ".git", "drizzle", "backups"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|mts)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

const files = sourceFiles(root).map((path) => ({
  name: relative(root, path).replaceAll("\\", "/"),
  text: readFileSync(path, "utf8").replaceAll("\r\n", "\n"),
}));
const serverFiles = files.filter((f) => /^\s*["']use server["']/m.test(f.text));

it("finds the server action files", () => {
  expect(serverFiles.map((f) => f.name)).toEqual(
    expect.arrayContaining(["app/batches/actions.ts", "app/rooms/actions.ts", "app/strains/actions.ts"]),
  );
});

it("only has \"use server\" at the top of a file, never inside a function", () => {
  for (const f of serverFiles) {
    const lines = f.text.split("\n").filter((l) => /^\s*["']use server["']/.test(l));
    expect(lines, f.name).toHaveLength(1);
    expect(f.text.startsWith('"use server";'), f.name).toBe(true);
  }
});

it("starts every server action with the access check", () => {
  let count = 0;
  for (const f of serverFiles) {
    // Every exported function, up to the first two statements of its body.
    const found = [...f.text.matchAll(/^export (?:async )?function (\w+)[\s\S]*?\) *(?::[^{]*)?\{\n([^\n]*)\n([^\n]*)/gm)];
    expect(
      /^export (?:const|let|var|default|class|\{|\*)/m.test(f.text),
      `${f.name} exports something other than a function`,
    ).toBe(false);
    for (const [, name, first, second] of found) {
      count++;
      if (NO_CHECK.has(`${f.name}:${name}`)) continue;
      expect(first.trim(), `${f.name}: ${name}`).toBe("const locked = await accessError();");
      expect(second.trim(), `${f.name}: ${name}`).toBe("if (locked) return { error: locked };");
    }
  }
  expect(count).toBeGreaterThanOrEqual(23);
});

it("checks the lock in every route handler", () => {
  const routes = files.filter((f) => f.name.endsWith("/route.ts"));
  expect(routes.map((r) => r.name)).toContain("app/import/template/route.ts");
  for (const r of routes) {
    const handlers = r.text.match(/^export .*\b(?:GET|HEAD|OPTIONS|POST|PUT|PATCH|DELETE)\b/gm) ?? [];
    const checked = r.text.match(/^export async function [A-Z]+\([^\n]*\{\n  if \(await accessError\(\)\) /gm) ?? [];
    expect(handlers.length, r.name).toBeGreaterThan(0);
    expect(checked.length, r.name).toBe(handlers.length);
  }
});

it("checks the lock on every page that loads data", () => {
  const pages = files.filter((f) => f.name.endsWith("/page.tsx") && f.name !== "app/unlock/page.tsx");
  expect(pages.length).toBeGreaterThanOrEqual(5);
  for (const p of pages) {
    const loads = p.text.split("await connection();").length - 1;
    const checks = p.text.split("await connection();\n  await requirePageAccess();").length - 1;
    expect(loads, `${p.name} loads data without connection()`).toBeGreaterThan(0);
    expect(checks, p.name).toBe(loads);
  }
});
