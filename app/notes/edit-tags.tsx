"use client";

import { useState, useTransition, type FormEvent } from "react";
import { orNoAnswer } from "@/app/save-form";
import { MAX_TAG_NAME } from "@/db/note-tags";
import { addTag, renameTag, setTagHidden, type TagState } from "./actions";
import type { Tag } from "./tag-checks";

const inputClass =
  "min-w-0 flex-1 rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const buttonClass = "rounded border border-zinc-300 px-3 text-sm dark:border-zinc-700";

/** The list of tags, at the bottom of the Notes page: add, rename, hide and bring back (T61). */
export function EditTags({ tags }: { tags: Tag[] }) {
  const hidden = tags.filter((t) => t.isHidden);
  return (
    <details>
      <summary className="font-medium">Edit tags</summary>
      <div className="mt-2 flex flex-col gap-4">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          A new name shows on older notes too. A hidden tag isn&apos;t offered for new notes, but notes
          that have it keep it.
        </p>
        <ul className="flex flex-col gap-3">
          {tags
            .filter((t) => !t.isHidden)
            .map((t) => (
              <TagRow key={t.id} tag={t} />
            ))}
        </ul>
        <NewTag />
        {hidden.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Hidden</p>
            <ul className="flex flex-col gap-3">
              {hidden.map((t) => (
                <TagRow key={t.id} tag={t} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}

/** Runs one save at a time and keeps what it said. */
function useSave() {
  const [state, setState] = useState<TagState>({});
  const [pending, startTransition] = useTransition();
  const save = (action: () => Promise<TagState>, onDone?: (result: TagState) => void) =>
    startTransition(async () => {
      const result = await orNoAnswer<TagState>(action);
      startTransition(() => {
        setState(result);
        if (!result.error) onDone?.(result);
      });
    });
  return { state, pending, save };
}

const ErrorLine = ({ error }: { error?: string }) =>
  error ? (
    <p role="alert" className="text-sm text-red-600">
      {error}
    </p>
  ) : null;

function TagRow({ tag }: { tag: Tag }) {
  // The name when the form opened, so a rename on another device since is noticed.
  const [opened, setOpened] = useState<string>();
  const { state, pending, save } = useSave();
  return (
    <li className="flex flex-col gap-1">
      {opened !== undefined ? (
        <form
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const formData = new FormData(e.currentTarget);
            formData.set("tagId", tag.id);
            formData.set("opened", opened);
            save(() => renameTag(formData), () => setOpened(undefined));
          }}
          className="flex flex-wrap items-center gap-3"
        >
          <input
            name="name"
            aria-label={`New name for ${opened}`}
            required
            autoComplete="off"
            maxLength={MAX_TAG_NAME}
            defaultValue={opened}
            className={inputClass}
          />
          <button type="submit" disabled={pending} className={buttonClass}>
            {pending ? "Saving…" : "Save name"}
          </button>
          <button type="button" disabled={pending} onClick={() => setOpened(undefined)} className="px-3 text-sm">
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="min-w-0 flex-1 wrap-anywhere">{tag.name}</span>
          <button
            type="button"
            onClick={() => setOpened(tag.name)}
            aria-label={`Rename ${tag.name}`}
            className={buttonClass}
          >
            Rename
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => save(() => setTagHidden(tag.id, !tag.isHidden))}
            aria-label={`${tag.isHidden ? "Bring back" : "Hide"} ${tag.name}`}
            className={buttonClass}
          >
            {tag.isHidden ? "Bring back" : "Hide"}
          </button>
        </div>
      )}
      {!pending && <ErrorLine error={state.error} />}
    </li>
  );
}

function NewTag() {
  const { state, pending, save } = useSave();
  const [name, setName] = useState("");
  return (
    <form
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        // A hidden one with that name isn't added again: it's under Hidden.
        save(() => addTag(name), (r) => r.tag && !r.tag.isHidden && setName(""));
      }}
      className="flex flex-col gap-1"
    >
      <label htmlFor="new-tag" className="text-sm font-medium">
        New tag
      </label>
      <div className="flex gap-3">
        <input
          id="new-tag"
          required
          autoComplete="off"
          maxLength={MAX_TAG_NAME}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Adding…" : "Add tag"}
        </button>
      </div>
      {!pending && <ErrorLine error={state.error} />}
      {!pending && state.tag?.isHidden && (
        <p className="text-sm">&quot;{state.tag.name}&quot; is hidden. Bring it back below.</p>
      )}
    </form>
  );
}
