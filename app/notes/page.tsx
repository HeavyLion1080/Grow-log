import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { Suspense } from "react";
import { connection } from "next/server";
import { loadBatches } from "../batches/batch-data";
import { compareText, placesOf } from "../batches/batch-view";
import { splitNotes } from "../batches/existing-steps";
import { eventTitle, followable } from "../batches/follow-ups";
import { readyTagOf } from "@/db/note-tags";
import { EditTags } from "./edit-tags";
import { zoneAt, type NoteRow } from "./note-view";
import { NotesList } from "./notes-list";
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
      const voidable = new Set(b.voidChoices.map((e) => e.id));
      return b.history
        // Its own only: one from before a split is on the original, which is listed too.
        .filter((e) => (e.type === "note" || e.type === "watered" || followable(e)) && voidable.has(e.id))
        .map((e) => ({
          kind: followable(e) ?? (e.type === "watered" ? "watering" : "note"),
          wateringId: e.wateringId ?? undefined,
          id: e.id,
          batchId: b.id,
          occurredAt: e.occurredAt,
          isEstimated: e.isEstimated,
          // Some were saved with a form's own line breaks.
          text: [e.type === "watered" ? eventTitle(e) : followable(e) && e.detail, splitNotes(e).own].filter(Boolean).join("\n").replaceAll("\r\n", "\n"),
          tagIds: e.tagIds ?? readyTagOf(e),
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
        }));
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
          Notes, problems and trainings from every batch, and waterings by hand if you pick the Feeding tag. Ratings, herms, and notes on other events like a harvest, are on the
          batch&apos;s own page.
        </p>
      </div>
      <Suspense fallback={<p className="text-zinc-500">Loading notes…</p>}>
        <Notes />
      </Suspense>
    </main>
  );
}
