// Runs before Claude edits a file or runs a command, and stops the risky ones.
// It catches slips. It isn't a lock: a command can be written in ways it doesn't know.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function onMain(file) {
  try {
    execFileSync("git", ["cat-file", "-e", `origin/main:${file}`], { cwd: root, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export function fileProblem(file, isOnMain = onMain) {
  const rel = path.relative(root, path.resolve(root, file)).replaceAll("\\", "/").toLowerCase();
  if (/(^|\/)\.env(\.|$)/.test(rel) && !rel.endsWith(".env.example"))
    return "Env files hold the database settings. Ask Abdul to change them by hand.";
  if (rel.startsWith("backups/")) return "backups/ holds dumps of the real grow. Leave it alone.";
  if (rel.startsWith("drizzle/") && rel.endsWith(".sql") && isOnMain(rel))
    return "This migration is on main, so live already ran it. Change db/schema.ts and generate a new one.";
  return null;
}

// A command starts at the beginning of a line, or after ; & | ( or a quote-free "then/do".
const START = String.raw`(?:^|[;&|(\n]|\b(?:then|do)\s)\s*(?:[A-Za-z_]+=\S*\s+)*`;
const starts = (command, rest) => new RegExp(START + rest, "im").test(command);

export function commandProblem(command) {
  if (starts(command, String.raw`(?:npx\s+(?:-y\s+)?)?vercel\s+(?:env\s+pull|build)\b`))
    return "vercel env pull and vercel build can put live's settings on this computer. Never run them here.";
  if (starts(command, String.raw`npm\s+run\s+db:(?:reset|backup)\b`) ||
      starts(command, String.raw`node\s+\S*(?:reset-db|backup-db)\.mts\b`))
    return "Abdul runs db:reset and db:backup by hand in a terminal.";
  if (starts(command, String.raw`git\s+push\b[^\n;&|]*(?:\s--force(?!-with-lease)\b|\s-f\b)`))
    return "No force push. Ask Abdul first.";
  if (starts(command, String.raw`git\s+push\s+(?:-\S+\s+)*origin\s+(?:\S+:)?main\b`))
    return "Nothing is pushed straight to main. Use a branch and a pull request.";
  if (starts(command, String.raw`(?:rm|del|mv|move|Remove-Item|Move-Item|Clear-Content)\b[^\n;&|]*(?:\bbackups\b|\.env\.local\b)`) ||
      /(?:^|[^0-9>&])>{1,2}\s*["']?(?:\.\/)?(?:\.env\.local|backups\/)/m.test(command) ||
      starts(command, String.raw`sed\s[^\n;&|]*-i[^\n;&|]*\.env\.local\b`))
    return "This would change backups/ or .env.local. Ask Abdul to do it by hand.";
  return null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let text = "";
  for await (const part of process.stdin) text += part;
  const { tool_input: input = {} } = JSON.parse(text);
  const file = input.file_path ?? input.notebook_path;
  const problem = (file && fileProblem(file)) || (input.command && commandProblem(input.command));
  if (problem) {
    console.error(`Blocked by .claude/hooks/guard.mjs: ${problem}`);
    process.exit(2);
  }
}
