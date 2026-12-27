import { expect, test } from "vitest";
import { commandProblem, fileProblem } from "./guard.mjs";

test("env files, backups and migrations on main can't be edited", () => {
  const isOnMain = (file: string) => file === "drizzle/0001_old.sql";
  for (const file of [".env.local", ".env", "backups/live.dump", "drizzle/0001_old.sql"])
    expect(fileProblem(file, isOnMain), file).toBeTruthy();
  for (const file of [".env.example", "drizzle/0099_new.sql", "app/page.tsx", "db/schema.ts"])
    expect(fileProblem(file, isOnMain), file).toBeNull();
});

test("risky commands are stopped", () => {
  for (const command of [
    "vercel env pull",
    "npx vercel env pull .env.local",
    "npm run lint && npx vercel build --prod",
    "npm run db:reset",
    "node scripts/backup-db.mts",
    "git push --force",
    "git push -f origin t59-notes",
    "git push origin main",
    "git push origin HEAD:main",
    "rm -rf backups",
    "Remove-Item backups -Recurse",
    "echo x > .env.local",
    "sed -i s/a/b/ .env.local",
  ])
    expect(commandProblem(command), command).toBeTruthy();
});

test("everyday commands and text that only names a risky one go through", () => {
  for (const command of [
    "npm run lint",
    "npm run db:seed",
    "git push -u origin t59-notes",
    "git push --force-with-lease origin t59-notes",
    "git push origin main-menu-fix".replace("main-menu-fix", "t59-main"),
    "grep -c . .env.local",
    'git commit -m "Never run vercel env pull"',
    "npx drizzle-kit generate",
    "ls backups",
  ])
    expect(commandProblem(command), command).toBeNull();
});
