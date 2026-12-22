"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MAX_SEARCH, type Choice } from "./batch-view";
import { SearchPick } from "./search-pick";

// The search box and dropdowns of a list that's searched and filtered in the browser, from its
// link: the Batches page (T90) and the Strains page (T99).

/**
 * Searches while typing. The text goes into the link once typing stops for a moment, since Safari
 * refuses too many link changes in a row.
 */
export function SearchBox({
  value,
  onSearch,
  label = "Search batches",
  placeholder = "Strain, breeder, label or #3",
}: {
  value: string;
  onSearch: (text: string) => void;
  label?: string;
  placeholder?: string;
}) {
  const id = useId();
  // Only while it's being typed. After that the box shows what's in the link.
  const [draft, setDraft] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function type(text: string) {
    setDraft(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSearch(text.trim()), 250);
  }
  // Leaving the box, e.g. by tapping a batch or a filter, searches right away.
  function finish() {
    clearTimeout(timer.current);
    if (draft !== undefined && draft.trim() !== value) onSearch(draft.trim());
    setDraft(undefined);
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        maxLength={MAX_SEARCH}
        placeholder={placeholder}
        value={draft ?? value}
        onChange={(e) => type(e.target.value)}
        // Enter also closes the phone's keyboard, so the list is in view.
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        onBlur={finish}
        className="w-full rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
      />
    </div>
  );
}

export type PickProps = {
  label: string;
  all?: string;
  value?: string;
  choices: Choice[];
  onPick: (value: string | undefined) => void;
};

/** A longer list than this can be searched. */
const MAX_PLAIN_CHOICES = 8;

/** One dropdown. `all` is the choice for nothing picked. A long one can be typed in, like Strain. */
export function Pick(props: PickProps) {
  const { all, choices } = props;
  if (all && choices.length > MAX_PLAIN_CHOICES) return <SearchPick {...props} all={all} />;
  return <PlainPick {...props} />;
}

function PlainPick({
  label,
  all,
  value,
  choices,
  onPick,
}: PickProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) => onPick(e.target.value || undefined)}
        className="w-full rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
      >
        {all && <option value="">{all}</option>}
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </div>
  );
}

