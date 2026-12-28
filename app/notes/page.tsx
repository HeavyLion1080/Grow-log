import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { Suspense } from "react";
import { connection } from "next/server";
import { loadBatches } from "../batches/batch-data";
import { plantCountLabel } from "../batches/batch-count";
import { compareText, placesOf } from "../batches/batch-view";
import { isStageStartEstimated, stagePeriods, stageStartedAt } from "../batches/day-counter";
import { EVENT_NAMES } from "../batches/event-names";
import { splitNotes } from "../batches/existing-steps";
import { followable } from "../batches/follow-ups";
import { readyTagOf } from "@/db/note-tags";
import { EditTags } from "./edit-tags";
import { isOtherNote, zoneAt, type NoteRow } from "./note-view";
import { NotesList } from "./notes-list";
import { plantName } from "../plants/plants";
import { loadTags } from "./tag-data";

async function Notes() {
  await connection();
  await requirePageAccess();

  const [{ batches, roomOptions }, tags] = await Promise.all([loadBatches(), loadTags()]);
  const places = placesOf(roomOptions);
  const notes = batches
    // An undone split's batches don't count.
    .filter((b) => !b.isSplitUndone)
    .flatMap((b): NoteRow[] => {
      const choices = new Map(b.voidChoices.map((e) => [e.id, e]));
      return b.history.flatMap((e, i): NoteRow[] => {
        // Its own only: one from before a split is on the original, which is listed too.
        const choice = choices.get(e.id);
        if (!choice) return [];
        const own = splitNotes(e).own;
        const kind = (e.type === "herm" ? "other" : followable(e)) ?? (e.type === "watered" ? "watering" : e.type === "note" ? "note" : "other");
        if (kind === "other" && !isOtherNote(e, own)) return [];
        const title = {
          note: undefined,
          problem: e.detail,
          training: e.detail,
          watering: choice.title,
          other: `${choice.title ?? e.taskName ?? (e.lossCount ? `Loss of ${plantCountLabel(e.lossCount)}` : undefined) ?? EVENT_NAMES[e.type]}${e.taskSkipped ? " (skipped)" : ""}`,
        }[kind];
        const until = b.history.slice(0, i + 1);
        return [
          {
            kind,
            wateringId: e.wateringId ?? undefined,
            id: e.id,
            batchId: b.id,
            occurredAt: e.occurredAt,
            isEstimated: e.isEstimated,
            // Some were saved with a form's own line breaks.
            text: [e.plantCode && plantName(e.plantCode), title, own].filter(Boolean).join("\n").replaceAll("\r\n", "\n"),
            tagIds: kind === "other" ? [] : (e.tagIds ?? readyTagOf(e)),
            stage: stagePeriods(until).at(-1)?.stage,
            stageStartedAt: stageStartedAt(until),
            isStageStartEstimated: isStageStartEstimated(until),
            roomId: places.get(zoneAt(b.history, e.id) ?? "")?.room.id,
            runId: b.runId ?? undefined,
            isArchived: b.stage === "Archived",
            isSplit: b.splitInto !== undefined,
            label: b.label,
            strainId: b.strainId,
            strainName: b.strainName,
            breeder: b.breeder,
            nicknames: b.nicknames,
            phenoId: b.phenoId,
            phenoNumber: b.phenoNumber,
          },
        ];
      });
    });

  // Only what at least one note has, so no choice leads to an empty list.
  const strains = new Map(
    notes.map((n) => [
      n.strainId,
      { value: n.strainId, label: n.strainName, keywords: [n.breeder, ...n.nicknames].join(", ") },
    ]),
  );
  const roomIds = new Set(notes.map((n) => n.roomId));
  const runs = new Map(
    batches.flatMap((b) =>
      b.runId && b.runName && notes.some((n) => n.runId === b.runId)
        ? [[b.runId, { value: b.runId, label: b.runName }] as const]
        : [],
    ),
  );
  return (
    <>
      <NotesList
        notes={notes}
        tags={tags}
        strains={[...strains.values()].sort((a, b) => compareText(a.label, b.label))}
        rooms={roomOptions.filter((r) => roomIds.has(r.id)).map((r) => ({ value: r.id, label: r.name }))}
        runs={[...runs.values()].sort((a, b) => compareText(a.label, b.label))}
      />
      <EditTags tags={tags} />
    </>
  );
}

export default function NotesPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <HomeLink />
      <ReloadOnReturn />
      <div>
        <h1 className="text-2xl font-semibold">Notes</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Notes, problems, trainings and herms from every batch, and what you wrote on other events, like a
          harvest. Waterings by hand show if you pick the Feeding tag.
        </p>
      </div>
      <Suspense fallback={<p className="text-zinc-500">Loading notes…</p>}>
        <Notes />
      </Suspense>
    </main>
  );
}
