"use server";

import { accessError } from "@/app/access/require-access";
import { refresh } from "next/cache";
import { eq } from "drizzle-orm";
import type { TickProgramState } from "@/app/batches/actions";
import { pickedTime } from "@/app/batches/event-time";
import { MAX_NOTES_LENGTH } from "@/app/batches/limits";
import { gallonsToMix, readAmountFields } from "@/app/batches/watering";
import { db } from "@/db";
import { MAX_GALLONS } from "@/db/readings";
import { DEFAULT_USER_ID, programChecks, recipes, reservoirFills, reservoirs } from "@/db/schema";
import { newestRecipe } from "./programs";
import { claimTurn } from "./turns";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ticks one turn of a reservoir's program (T286): one fill for every table it feeds. Sent and retried like tickProgram. */
export async function tickFill(formData: FormData): Promise<TickProgramState> {
  const locked = await accessError();
  if (locked) return { error: locked };
  // TODO: check the logged-in user once logins exist.
  const get = (name: string) => String(formData.get(name) ?? "");
  const [id, tableProgramId, stepId, fillId, recipeId] = ["id", "tableProgramId", "stepId", "wateringId", "recipeId"].map((n) => get(n).toLowerCase());
  const turn = Number(get("turn"));
  if (![id, tableProgramId, stepId, fillId].every((v) => UUID.test(v)) || (recipeId && !UUID.test(recipeId)) || !Number.isInteger(turn)) {
    return { error: "Reload the page and try again." };
  }
  const day = get("date");
  const time = pickedTime(day, get("timeZone"));
  if (time.error !== undefined) return { error: time.error };
  const read = readAmountFields(get);
  if (read.error !== undefined) return { error: read.error };
  if (read.measuredAs === "per_plant") return { error: "A reservoir's amount is for the whole tank. Pick \"for all of them together\"." };
  const gallons = read.amount && read.unit ? Math.round(gallonsToMix({ amount: read.amount, unit: read.unit, measuredAs: "total" }, 1) * 10) / 10 : null;
  if (gallons !== null && (gallons <= 0 || gallons > MAX_GALLONS)) return { error: `A fill is at most ${MAX_GALLONS} gallons.` };
  const notes = get("notes").trim();
  if (notes.length > MAX_NOTES_LENGTH) return { error: `Notes can't be longer than ${MAX_NOTES_LENGTH} characters.` };

  let result: TickProgramState;
  try {
    result = await db.transaction(async (tx): Promise<TickProgramState> => {
      const claimed = await claimTurn(tx, { id, tableProgramId, turn, stepId, stepName: get("stepName"), day, timeZone: get("timeZone") });
      const saved = { saved: { eventIds: [], batches: 0, plants: 0, movedStarts: 0 } };
      if (claimed.isSaved) return saved;
      if (claimed.wasTicked) return { wasTicked: true };
      if (claimed.error !== undefined || !claimed.step || !claimed.reservoirId) return { error: claimed.error ?? "This program is on a table. Reload the page and try again." };
      const all = await tx.select().from(recipes);
      // The version the page showed, which is what was mixed.
      const recipe = all.find((r) => r.id === recipeId);
      const isSameRecipe = claimed.step.recipeId ? newestRecipe(all, claimed.step.recipeId)?.id === newestRecipe(all, recipeId)?.id : !recipeId;
      if (!isSameRecipe) return { error: "The program was changed, so nothing was saved. The page is up to date again." };
      await tx.select({ id: reservoirs.id }).from(reservoirs).where(eq(reservoirs.id, claimed.reservoirId)).for("no key update");
      const stepName = claimed.step.name ?? recipe!.name;
      await tx.insert(reservoirFills).values({
        id: fillId, reservoirId: claimed.reservoirId, userId: DEFAULT_USER_ID, kind: "fill", filledAt: time.occurredAt, gallons, recipeId: recipeId || null,
        notes: [!recipe && stepName, notes].filter(Boolean).join("\n") || null,
      });
      await tx.insert(programChecks).values({ id, tableProgramId, turn, programStepId: stepId, recipeId: recipeId || null, stepName, day, eventIds: [], fillId, userId: DEFAULT_USER_ID });
      return saved;
    });
  } catch (err) {
    console.error("tickFill failed", err);
    return { error: "Couldn't save the fill. Nothing was saved. Please try again." };
  }
  refresh();
  return result;
}
