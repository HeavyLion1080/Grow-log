"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import Link from "next/link";
import { KeepInView } from "../batches/form-bar";
import { TestDatabaseNote } from "../batches/test-database";
import { deviceTimeZone } from "../batches/use-today";
import { tapLinkClass } from "../tap-size";
import { importSheet, type ImportState } from "./actions";
import { counted, fileError } from "./file-limits";
import type { ImportPreview } from "./preview";

const primaryClass =
  "rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";

/**
 * Picks a sheet, checks it, shows what it would save, and saves it (T75). `takenText` says why the
 * app can't take one any more. It's drawn in here, so the message after a save stays.
 */
export function ImportForm({ takenText }: { takenText?: string }) {
  // Read into memory when it's picked. A browser can refuse to read a file that was saved again
  // since, and what was checked has to be what's saved.
  const [picked, setPicked] = useState<File>();
  const [pickError, setPickError] = useState<string>();
  const [isReading, setIsReading] = useState(false);
  const latestPick = useRef(0);
  // An answer is about the file that was sent. Another file drops it.
  const [checked, setChecked] = useState<File>();
  const [state, send, pending] = useSaveAction(
    async (_prev: ImportState, formData: FormData) => {
      try {
        return await importSheet(formData);
      } catch {
        // The connection dropped, so a save may have gone through.
        return formData.has("acceptedKey")
          ? { error: "Lost the connection, so it may be saved already. Open Home to see, before you try again." }
          : { error: "Couldn't reach the app. Check your connection and try again." };
      }
    },
    {},
  );
  const answer = pending || checked !== picked ? {} : state;

  async function pick(file: File | undefined) {
    const mine = ++latestPick.current;
    setPicked(undefined);
    setPickError(undefined);
    if (!file) return;
    const wrong = fileError(file.name, file.size);
    if (wrong) return setPickError(wrong);
    setIsReading(true);
    try {
      const copy = new File([await file.arrayBuffer()], file.name, { type: file.type });
      if (mine === latestPick.current) setPicked(copy);
    } catch {
      if (mine === latestPick.current) setPickError("Couldn't read that file. Pick it again.");
    } finally {
      if (mine === latestPick.current) setIsReading(false);
    }
  }

  // A file picked before the page was ready, e.g. on a slow phone, never reached onChange.
  const fileBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (fileBox.current?.files?.length) {
      fileBox.current.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }, []);

  function submit(acceptedKey?: string) {
    if (!picked) return;
    const formData = new FormData();
    formData.set("file", picked);
    formData.set("timeZone", deviceTimeZone());
    if (acceptedKey) formData.set("acceptedKey", acceptedKey);
    setChecked(picked);
    startTransition(() => send(formData));
  }

  if (state.done) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <p className="text-green-700">
          Imported {counted(state.done.batches, "batch", "batches")} (
          {counted(state.done.plants, "plant", "plants")}).
        </p>
        <p>
          <Link href="/" className={tapLinkClass}>
            See what&apos;s growing on Home
          </Link>
        </p>
      </div>
    );
  }
  if (takenText) {
    return (
      <div className="flex flex-col gap-2">
        <p>{takenText}</p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          If you just imported a sheet, it&apos;s saved. Add anything else on the{" "}
          <Link href="/strains" className={tapLinkClass}>
            Strains
          </Link>{" "}
          and{" "}
          <Link href="/batches" className={tapLinkClass}>
            Batches
          </Link>{" "}
          pages.
        </p>
      </div>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-col gap-4"
    >
      <label className="flex flex-col gap-1">
        <span className="font-medium">Your filled-in sheet (.xlsx)</span>
        <input
          ref={fileBox}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          disabled={pending}
          // Emptied first, so picking the same file again after fixing it counts as a new pick.
          onClick={(e) => {
            e.currentTarget.value = "";
          }}
          onChange={(e) => void pick(e.target.files?.[0])}
          className="min-h-11 rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>
      {picked && <p className="text-sm wrap-anywhere">Picked: {picked.name}</p>}
      {pickError && <p className="text-sm text-red-600">{pickError}</p>}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        After changing the sheet, save it and pick it again here.
      </p>
      <button
        type="submit"
        disabled={!picked || pending || isReading}
        className={`self-start ${answer.preview ? "rounded border border-zinc-300 px-4 py-2 disabled:opacity-50 dark:border-zinc-700" : primaryClass}`}
      >
        {pending ? "Working…" : answer.preview ? "Check again" : "Check the sheet"}
      </button>

      {answer.error && (
        <KeepInView>
          <p role="alert" className="text-red-600">
            {answer.error}
          </p>
        </KeepInView>
      )}
      {answer.problems && (
        <KeepInView>
          <div role="alert" className="flex flex-col gap-2">
            <p className="text-red-600">
              {counted(answer.problems.length, "thing", "things")} to fix in the sheet. Nothing was saved.
            </p>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
              {answer.problems.map((p, i) => (
                <li key={i} className="wrap-anywhere">
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </KeepInView>
      )}
      {!answer.preview && <Skipped rows={answer.skipped} />}
      {answer.preview && (
        <>
          <Preview preview={answer.preview} />
          <TestDatabaseNote />
          <button type="button" onClick={() => submit(state.key)} className={`self-start ${primaryClass}`}>
            Import {counted(answer.preview.counts.batches, "batch", "batches")} (
            {counted(answer.preview.counts.plants, "plant", "plants")})
          </button>
        </>
      )}
    </form>
  );
}

/** An EXAMPLE row is never imported, so say which, in case someone typed over one. */
function Skipped({ rows }: { rows?: string[] }) {
  if (!rows || rows.length === 0) return null;
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      Left out, since the first box starts with EXAMPLE: {rows.join(", ")}.
    </p>
  );
}

function Preview({ preview }: { preview: ImportPreview }) {
  const { counts } = preview;
  return (
    <section aria-label="What will be saved" className="flex flex-col gap-3">
      <KeepInView>
        <h2 className="text-lg font-medium">Nothing is saved yet. Check this first:</h2>
      </KeepInView>
      {preview.warnings.length > 0 && (
        <div className="flex flex-col gap-1 text-sm text-amber-700 dark:text-amber-500">
          <p className="font-medium">Worth a look. You can still import it.</p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {preview.warnings.map((w, i) => (
              <li key={i} className="wrap-anywhere">
                {w}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Skipped rows={preview.skipped} />
      {preview.stages.map((s) => (
        <Fold
          key={s.stage}
          title={`${s.stage}: ${counted(s.batches, "batch", "batches")}, ${counted(s.plants, "plant", "plants")}`}
          rows={s.rows}
        />
      ))}
      <Fold
        title={`${counted(counts.strains, "strain", "strains")}, ${counted(counts.phenos, "pheno", "phenos")}`}
        rows={preview.strains.map((s) => `${s.name}: ${s.phenos}`)}
      />
      <Fold
        title={`${counted(counts.rooms, "room", "rooms")}, ${counted(counts.tables, "table", "tables")}, ${counted(counts.zones, "zone", "zones")}`}
        rows={preview.rooms.map((r) => `${r.name} (${r.type}): ${r.tables.join("; ")}`)}
      />
    </section>
  );
}

function Fold({ title, rows }: { title: string; rows: string[] }) {
  return (
    <details className="rounded border border-zinc-300 px-3 dark:border-zinc-700">
      <summary className="font-medium">{title}</summary>
      <ul className="flex flex-col gap-1 pb-3 text-sm">
        {rows.map((r, i) => (
          <li key={i} className="wrap-anywhere">
            {r}
          </li>
        ))}
      </ul>
    </details>
  );
}
