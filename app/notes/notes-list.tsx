"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import type { Choice } from "../batches/batch-view";
import { dayNumber, hasDayCount, stageDayLabel } from "../batches/day-counter";
import { EstimatedTag } from "../batches/estimated-tag";
import { formatCalendarDay } from "../batches/format-day";
import { Pick, SearchBox } from "../batches/list-controls";
import { tagClass } from "../batches/tag-class";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { tapLinkClass } from "../tap-size";
import {
  groupNotes,
  matchesNote,
  noteViewQuery,
  readNoteView,
  type NoteGroup,
  type NoteRow,
  type NoteView,
} from "./note-view";
import { tagNames, type Tag } from "./tag-checks";

const PAGE = 100;
/** With more batches than this, a note's batches start folded. */
const FEW_BATCHES = 3;

/** Every note, searched and filtered from the page's link, like the Batches page's list. */
export function NotesList({
  notes,
  tags,
  strains,
  rooms,
  runs,
}: {
  notes: NoteRow[];
  tags: Tag[];
  strains: Choice[];
  rooms: Choice[];
  runs: Choice[];
}) {
  // Empty on the server, which doesn't know the device's time zone, so the list is filled in later.
  const today = useToday();
  const used = new Set(notes.flatMap((n) => n.tagIds));
  const tagChoices = tags
    // A hidden one only while a note still has it.
    .filter((t) => !t.isHidden || used.has(t.id))
    .map((t) => ({ value: t.id, label: t.isHidden ? `${t.name} (hidden)` : t.name }));
  const view = readNoteView(useSearchParams(), { tags: tagChoices, strains, rooms, runs });
  const query = noteViewQuery(view);
  // How many are shown, starting over when the filter changes.
  const [more, setMore] = useState({ query: "", count: PAGE });
  const count = more.query === query ? more.count : PAGE;
  // Not router.push: nothing has to load, and Back should leave the page, like on the Batches page.
  const change = (next: Partial<NoteView>) =>
    window.history.replaceState(null, "", `/notes${noteViewQuery({ ...view, ...next })}`);

  const nameById = new Map(tags.map((t) => [t.id, t.name]));
  const matching = notes.filter((n) => matchesNote(n, view, nameById));
  const groups = today ? groupNotes(matching, deviceTimeZone()) : [];

  if (notes.length === 0) {
    return (
      <p className="text-zinc-500">
        No notes yet. Add one with &quot;Add note&quot; on a batch&apos;s page, or with &quot;Note
        several&quot; on the{" "}
        <Link href="/batches" className={tapLinkClass}>
          Batches page
        </Link>
        .
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <SearchBox
        value={view.search ?? ""}
        onSearch={(search) => change({ search: search || undefined })}
        label="Search notes"
        placeholder="Words, strain, label or #3"
      />
      <div className="grid grid-cols-2 gap-3">
        <Pick label="Tag" all="All notes" value={view.tag} choices={tagChoices} onPick={(tag) => change({ tag })} />
        <Pick label="Strain" all="All strains" value={view.strain} choices={strains} onPick={(strain) => change({ strain })} />
        <Pick label="Room at the time" all="All rooms" value={view.room} choices={rooms} onPick={(room) => change({ room })} />
        {runs.length > 0 && (
          <Pick label="Run" all="All runs" value={view.run} choices={runs} onPick={(run) => change({ run })} />
        )}
      </div>
      {today && (
        <div className="flex flex-wrap items-center gap-x-4 text-sm text-zinc-600 dark:text-zinc-400">
          <p role="status">
            {groups.length === 0 ? "No notes match." : `${groups.length} ${groups.length === 1 ? "note" : "notes"}`}
          </p>
          {query && (
            <button
              type="button"
              onClick={() => window.history.replaceState(null, "", "/notes")}
              className="underline"
            >
              Clear filters
            </button>
          )}
        </div>
      )}
      <ol className="flex flex-col gap-4">
        {groups.slice(0, count).map((g) => (
          <li key={g.key} className="border-l-2 border-zinc-300 pl-3 text-sm dark:border-zinc-700">
            <Note group={g} tags={tagNames(g.tagIds, nameById)} rooms={rooms} />
          </li>
        ))}
      </ol>
      {groups.length > count && (
        <button
          type="button"
          onClick={() => setMore({ query, count: count + PAGE })}
          className="self-start rounded border border-zinc-300 px-3 text-sm dark:border-zinc-700"
        >
          Show {Math.min(PAGE, groups.length - count)} more
        </button>
      )}
    </div>
  );
}

function Note({ group: { day, text, notes }, tags, rooms }: { group: NoteGroup; tags: string[]; rooms: Choice[] }) {
  const batches = (
    <ul>
      {notes.map((n) => (
        <li key={n.id} className="flex flex-wrap items-center gap-x-2">
          <Link href={`/batches/${n.batchId}`} className={tapLinkClass}>
            {n.strainName} #{n.phenoNumber}
          </Link>
          <span className="text-zinc-500">
            {n.label}
            {n.roomId && ` · ${rooms.find((r) => r.value === n.roomId)?.label ?? ""}`}
          </span>
          {n.stage && hasDayCount(n.stage) && (
            <span className="text-zinc-500">
              {n.stageStartedAt
                ? stageDayLabel(n.stage, dayNumber(n.stageStartedAt, { today: day, timeZone: deviceTimeZone() }))
                : `${n.stage} (start date unknown)`}
              {n.stageStartedAt && n.isStageStartEstimated && !n.isEstimated && <EstimatedTag />}
            </span>
          )}
          {n.isEstimated && <EstimatedTag />}
          {n.isArchived && <span className={tagClass}>Archived</span>}
          {n.isSplit && <span className={tagClass}>Split since</span>}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{formatCalendarDay(day)}</span>
        {tags.map((name) => (
          <span key={name} className={tagClass}>
            {name}
          </span>
        ))}
      </p>
      <p className="whitespace-pre-wrap wrap-anywhere">{text}</p>
      {notes.length > FEW_BATCHES ? (
        <details>
          <summary>On {notes.length} batches</summary>
          {batches}
        </details>
      ) : (
        batches
      )}
    </>
  );
}
