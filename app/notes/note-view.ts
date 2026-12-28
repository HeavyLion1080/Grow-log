import { MALE_ARCHIVE_NOTE } from "../batches/app-reasons";
import { matchesSearch, searchable, type PhenoRef } from "../batches/batch-view";
import type { Stage } from "../batches/batch-status";
import { dayIn } from "../batches/event-time";

// What the Notes page shows (T61): every note, filtered from the page's link, with the same note on
// several batches shown once. Plain functions, so they're tested without a browser.

/** One note on one batch. */
export type NoteRow = PhenoRef & {
  id: string;
  /** A problem or training is listed too, under the ready-made tag for it (T116, T27). */
  kind: "note" | "problem" | "training" | "watering" | "other";
  /** The stage the batch was in then, and since when, if that's known. */
  stage?: Stage;
  stageStartedAt?: Date;
  isStageStartEstimated: boolean;
  /** Waterings only (T117): the same on every batch watered together. */
  wateringId?: string;
  batchId: string;
  occurredAt: Date;
  isEstimated: boolean;
  text: string;
  /** Sorted. */
  tagIds: string[];
  /** The room the batch was in at the time, from its moves. */
  roomId?: string;
  /** The run the batch is in now. */
  runId?: string;
  isArchived: boolean;
  isSplit: boolean;
};

export type NoteView = {
  search?: string;
  tag?: string;
  strain?: string;
  room?: string;
  run?: string;
};

const KEYS = ["search", "tag", "strain", "room", "run"] as const;

/** Reads the view from the page's link. Anything that doesn't exist is left out. */
export function readNoteView(
  params: { get: (name: string) => string | null },
  known: Record<"tags" | "strains" | "rooms" | "runs", { value: string }[]>,
  maxSearch = 100,
): NoteView {
  const pick = (name: string, choices: { value: string }[]) =>
    choices.find((c) => c.value === params.get(name))?.value;
  return {
    search: params.get("search")?.trim().slice(0, maxSearch) || undefined,
    tag: pick("tag", known.tags),
    strain: pick("strain", known.strains),
    room: pick("room", known.rooms),
    run: pick("run", known.runs),
  };
}

export function noteViewQuery(view: NoteView): string {
  const params = new URLSearchParams();
  for (const key of KEYS) if (view[key]) params.set(key, view[key]);
  return params.size > 0 ? `?${params}` : "";
}

/**
 * True if the note fits everything picked. Each word typed has to be in its text, its tags or its
 * batch's strain, breeder or label, in any order. "#4" is a pheno's number, like on the Batches page.
 */
export function matchesNote(
  note: NoteRow,
  view: NoteView,
  tagNameById: ReadonlyMap<string, string>,
): boolean {
  const text = searchable([note.text, ...note.tagIds.map((id) => tagNameById.get(id) ?? "")].join(" "));
  return (
    // Some water every day, which would bury the notes, so only under their tag.
    (view.tag ? note.tagIds.includes(view.tag) : note.kind !== "watering") &&
    (!view.strain || note.strainId === view.strain) &&
    (!view.room || note.roomId === view.room) &&
    (!view.run || note.runId === view.run) &&
    (view.search ?? "")
      .split(/\s+/)
      .every((word) => isInText(text, searchable(word)) || matchesSearch(note, word))
  );
}

/** "#4" isn't in "#40", like on the Batches page. */
function isInText(text: string, word: string): boolean {
  return /^#\d+$/.test(word) ? new RegExp(`${word}(?!\\d)`).test(text) : text.includes(word);
}

/** The same note on one or more batches. */
export type NoteGroup = {
  key: string;
  /** The day on the device, as YYYY-MM-DD. */
  day: string;
  text: string;
  tagIds: string[];
  notes: NoteRow[];
};

/**
 * Notes with the same day, text and tags together, newest first. By what they say and not by how they
 * were saved, since nothing links notes saved together.
 */
export function groupNotes(notes: NoteRow[], timeZone: string): NoteGroup[] {
  const groups = new Map<string, NoteGroup>();
  for (const note of notes.toSorted((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())) {
    const day = dayIn(timeZone, note.occurredAt);
    const { kind, text, tagIds, wateringId } = note;
    const key = JSON.stringify([day, kind, text, tagIds, wateringId]);
    const group = groups.get(key);
    if (group) group.notes.push(note);
    else groups.set(key, { key, day, text, tagIds, notes: [note] });
  }
  return [...groups.values()];
}

/**
 * Whether an event other than a note, problem, training or watering is listed: any with the grower's own
 * notes, and every herm. Not a change to the batch itself, or what the app wrote by itself.
 */
export function isOtherNote({ type, notes }: { type: string; notes: string | null }, own: string | null): boolean {
  return type === "herm" || (!!own && type !== "edited" && notes !== MALE_ARCHIVE_NOTE);
}

/** The zone a batch was in when an event was logged: that of its last move, which can be the event itself. */
export function zoneAt(
  history: { id: string; type: string; zoneId: string | null }[],
  eventId: string,
): string | undefined {
  const at = history.findIndex((e) => e.id === eventId);
  return history.slice(0, at + 1).findLast((e) => e.type === "moved")?.zoneId ?? undefined;
}
