import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { isId } from "@/app/notes/tag-checks";
import { db } from "@/db";
import { saves } from "@/db/schema";
import { readAnswer } from "./read-answer";
import type { Transaction } from "./saved-events";

// Server-side only (T328). On weak wifi a save can get through while its answer doesn't. The form then
// sends the same ID again (`useSaveAction` with `savedWhen`), and gets the first answer, not a second save.

/** Answers to the app's own questions, and what it filled in itself: they can differ on a second try. */
const NOT_TYPED = new Set(["saveId", "acceptedWarning", "acceptedStrains", "heightAnswer", "harvestToo", "harvestKey", "numbers", "timeZone"]);

function sentHash(formData: FormData): string {
  const typed = [...formData].filter(([name]) => !NOT_TYPED.has(name)).map(([name, value]) => [name, String(value)]);
  return createHash("sha256").update(JSON.stringify(typed.sort(([a, x], [b, y]) => a.localeCompare(b) || x.localeCompare(y)))).digest("hex");
}

/** For a check that runs before the save's transaction, and would trip over what was saved already. */
export async function isSavedAlready(formData: FormData): Promise<boolean> {
  const id = String(formData.get("saveId") ?? "");
  if (!isId(id)) return false;
  return (await db.select({ id: saves.id }).from(saves).where(eq(saves.id, id))).length > 0;
}

/**
 * Runs a save inside its transaction, unless this form's was saved already: then it answers the same
 * again. The answer is only kept if `isSaved` says it saved. Without an ID (a page from before this, or
 * the weighing screen, which refuses a second weight by itself) it just runs.
 */
export async function once<T extends { error?: string }>(
  tx: Transaction,
  formData: FormData,
  isSaved: (answer: T) => boolean,
  run: () => Promise<T>,
): Promise<T | { error: string }> {
  const id = String(formData.get("saveId") ?? "").toLowerCase();
  if (!isId(id)) return run();
  // Two tries at the same moment take turns.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`);
  const sent = sentHash(formData);
  const [before] = await tx.select().from(saves).where(eq(saves.id, id));
  if (before) {
    if (before.sent === sent) return readAnswer<T>(before.answer);
    return { error: "This was saved already, the way you first sent it. What you changed since wasn't. Close this, and use Fix a mistake if it needs changing." };
  }
  const answer = await run();
  if (isSaved(answer)) await tx.insert(saves).values({ id, sent, answer: JSON.stringify(answer) });
  return answer;
}

export const isOk = (answer: { ok?: boolean }) => answer.ok === true;
