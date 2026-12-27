// Runs when Claude finishes a step: lint and the type check, side by side, if code changed.
import { execFileSync, spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let text = "";
for await (const part of process.stdin) text += part;
// Claude was already sent back once for this: don't go round in circles.
if (JSON.parse(text || "{}").stop_hook_active) process.exit(0);

const changed = execFileSync("git", ["status", "--porcelain", "-uall"], { cwd: root, encoding: "utf8" });
if (!/\.(ts|tsx|mts|mjs)"?$/m.test(changed)) process.exit(0);

const run = (args) =>
  new Promise((done) => {
    const child = spawn(process.execPath, args, { cwd: root });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", (e) => done(String(e)));
    child.on("close", (code) => done(code === 0 ? "" : out || `exit ${code}`));
  });

const problems = (
  await Promise.all([
    run(["node_modules/eslint/bin/eslint.js", "--cache", "--cache-location", "node_modules/.cache/eslint/"]),
    run(["node_modules/typescript/bin/tsc", "--noEmit"]),
  ])
).filter(Boolean);
if (problems.length) {
  console.error(`Lint or the type check failed:\n${problems.join("\n").slice(0, 6000)}`);
  process.exit(2);
}
