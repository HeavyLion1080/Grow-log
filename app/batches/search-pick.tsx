"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { findChoices, foundBy, type Choice } from "./batch-view";

/** A longer list than this can be typed in, instead of the phone's own dropdown. */
export const MAX_PLAIN_CHOICES = 8;

type Props = {
  label: string;
  /** The choice for nothing picked, e.g. "All strains". */
  all: string;
  /** In a form, something has to be picked, so `all` only shows until then and isn't a choice. */
  isRequired?: boolean;
  disabled?: boolean;
  value?: string;
  choices: Choice[];
  onPick: (value: string | undefined) => void;
};

const boxClass =
  "w-full rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * A dropdown that can be typed in, for a long list like the strains: it opens a box to type in,
 * with the choices that match under it. It opens in place, not on top, so a phone's keyboard
 * doesn't cover it. Arrow keys, Enter and Escape work too.
 */
export function SearchPick({ label, all, isRequired, disabled, value, choices, onPick }: Props) {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [wantsOpen, setIsOpen] = useState(false);
  // The choices aren't buttons, so a disabled form wouldn't lock them.
  const isOpen = wantsOpen && !disabled;
  const [typed, setTyped] = useState("");
  const [active, setActive] = useState(0);

  // "All" is only there until something is typed, so Enter picks the first match.
  const found: { value?: string; label: string; keywords?: string }[] = [
    ...(isRequired || typed.trim() ? [] : [{ label: all }]),
    ...findChoices(choices, typed),
  ];
  const optionId = (i: number) => `${id}-option-${i}`;

  function open() {
    setTyped("");
    setActive(0);
    setIsOpen(true);
  }
  function close() {
    setIsOpen(false);
    buttonRef.current?.focus();
  }
  function choose(picked: string | undefined) {
    onPick(picked);
    close();
  }
  function goTo(i: number) {
    const next = Math.max(0, Math.min(i, found.length - 1));
    setActive(next);
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown") goTo(active + 1);
    else if (e.key === "ArrowUp") goTo(active - 1);
    else if (e.key === "Escape") close();
    else if (e.key === "Enter") {
      if (found[active]) choose(found[active].value);
    } else return;
    e.preventDefault();
  }

  return (
    <div className={`flex min-w-0 flex-col gap-1 ${isOpen ? "col-span-2" : ""}`}>
      <span id={`${id}-label`} className="text-sm font-medium">
        {label}
      </span>
      <button
        ref={buttonRef}
        id={`${id}-button`}
        type="button"
        aria-labelledby={`${id}-label ${id}-button`}
        aria-expanded={isOpen}
        disabled={disabled}
        onClick={isOpen ? close : open}
        className={`${boxClass} flex items-center justify-between gap-2 text-left disabled:opacity-50`}
      >
        <span className="truncate">{choices.find((c) => c.value === value)?.label ?? all}</span>
        <span aria-hidden className="text-xs">
          {isOpen ? "▴" : "▾"}
        </span>
      </button>
      {isOpen && (
        <div className="flex flex-col gap-1">
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-label={`Type to find: ${label}`}
            aria-expanded
            aria-controls={`${id}-list`}
            aria-activedescendant={found.length > 0 ? optionId(active) : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            autoCorrect="off"
            placeholder="Type to find"
            value={typed}
            onChange={(e) => {
              // Not a change to a form it's in: only a pick is.
              e.stopPropagation();
              setTyped(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className={boxClass}
          />
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            className="max-h-64 overflow-y-auto rounded border border-zinc-300 dark:border-zinc-700"
          >
            {found.map((c, i) => (
              <li
                key={c.value ?? "all"}
                id={optionId(i)}
                role="option"
                aria-selected={c.value === value}
                onClick={() => choose(c.value)}
                className={`flex min-h-11 cursor-pointer items-center px-3 py-2 ${i === active ? "bg-zinc-100 dark:bg-zinc-800" : ""} ${c.value === value ? "font-medium" : ""}`}
              >
                <span className="min-w-0 wrap-anywhere">
                  {c.label}
                  {c.value !== undefined && foundBy({ ...c, value: c.value }, typed) && (
                    <span className="block text-sm font-normal text-zinc-600 dark:text-zinc-400">
                      {c.keywords}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {found.length === 0 && <p className="text-sm text-zinc-500">Nothing matches.</p>}
        </div>
      )}
    </div>
  );
}
