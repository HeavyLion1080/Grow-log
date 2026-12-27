"use client";

import { useState, useTransition } from "react";
import { MAX_TAG_NAME } from "@/db/note-tags";
import { addTag, setTagHidden, type TagState } from "./actions";
import type { Tag } from "./tag-checks";
import { useTags } from "./tags-provider";

/** A tag to tick, filled in once it is, like the choices in "Fix a mistake". */
const chipClass = [
  "flex min-h-11 cursor-pointer items-center gap-2 rounded border border-zinc-300 px-3 text-sm",
  "has-checked:border-zinc-900 has-checked:bg-zinc-900 has-checked:text-white",
  "has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
  "dark:border-zinc-700 dark:has-checked:border-zinc-100 dark:has-checked:bg-zinc-100",
  "dark:has-checked:text-zinc-900",
].join(" ");

/** Without a signal, so the note that's being typed stays on screen. */
const noAnswer = (): TagState => ({ error: "No answer from the app. Try again." });

/**
 * What a note is about (T61), sent as `tagId`. Never required. A new tag is saved right away, by
 * itself, then ticked, and what's typed in the rest of the form stays. `had` are the tags the note
 * has already: a hidden one of those can stay.
 */
export function TagPicker({ had = [] }: { had?: string[] }) {
  const saved = useTags();
  // Added here, until the page has them too.
  const [added, setAdded] = useState<Tag[]>([]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(had));
  const [isAdding, setIsAdding] = useState(false);
  const [name, setName] = useState("");
  const [state, setState] = useState<TagState>({});
  const [pending, startTransition] = useTransition();

  const tags = [...saved, ...added.filter((t) => !saved.some((s) => s.id === t.id))].filter(
    (t) => !t.isHidden || had.includes(t.id) || added.some((a) => a.id === t.id),
  );
  const tick = (id: string, isTicked: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (isTicked) next.add(id);
      else next.delete(id);
      return next;
    });

  function finish(result: TagState) {
    setState(result);
    if (!result.tag || result.tag.isHidden) return;
    const tag = result.tag;
    setAdded((prev) => [...prev.filter((t) => t.id !== tag.id), tag]);
    tick(tag.id, true);
    setName("");
    setIsAdding(false);
  }
  const add = () =>
    startTransition(async () => {
      const result = await addTag(name).catch(noAnswer);
      startTransition(() => finish(result));
    });
  const bringBack = (id: string) =>
    startTransition(async () => {
      const result = await setTagHidden(id, false).catch(noAnswer);
      startTransition(() => finish(result));
    });

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Tags (optional)</legend>
      <div className="flex flex-wrap gap-2">
        {tags.map((t) => (
          <label key={t.id} className={chipClass}>
            <input
              type="checkbox"
              name="tagId"
              value={t.id}
              checked={ticked.has(t.id)}
              onChange={(e) => tick(t.id, e.target.checked)}
            />
            <span className="wrap-anywhere">
              {t.name}
              {t.isHidden && !added.some((a) => a.id === t.id) && " (hidden)"}
            </span>
          </label>
        ))}
        {!isAdding && (
          <button type="button" onClick={() => setIsAdding(true)} className="px-3 text-sm underline">
            New tag
          </button>
        )}
      </div>
      {isAdding && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-sm">New tag</span>
            <input
              type="text"
              // A tag that's typed but not added would be left out of the note without a word.
              ref={(box) => box?.setCustomValidity(name.trim() ? "Add this tag or cancel it first." : "")}
              autoFocus
              autoComplete="off"
              maxLength={MAX_TAG_NAME}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setState({});
              }}
              // Adds the tag. The note itself isn't finished yet.
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (!pending) add();
              }}
              className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </label>
          <div className="flex gap-4">
            <button
              type="button"
              onClick={add}
              disabled={pending}
              className="rounded border border-zinc-300 px-3 text-sm dark:border-zinc-700"
            >
              {pending ? "Adding…" : "Add tag"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setIsAdding(false);
                setName("");
                setState({});
              }}
              className="px-3 text-sm"
            >
              Cancel tag
            </button>
          </div>
          {state.error && !pending && (
            <p role="alert" className="text-sm text-red-600">
              {state.error}
            </p>
          )}
          {state.tag?.isHidden && !pending && (
            <div className="flex flex-wrap items-center gap-x-3 text-sm">
              <p>&quot;{state.tag.name}&quot; is there already, but hidden.</p>
              <button type="button" onClick={() => bringBack(state.tag!.id)} className="underline">
                Bring it back
              </button>
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
