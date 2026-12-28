"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

type AddForm = {
  open: () => void;
  close: () => void;
  /** Nothing typed is left to keep, so the form is gone on the next visit. */
  saved: () => void;
};
const AddFormContext = createContext<AddForm | undefined>(undefined);

/** For a form inside an `AddMenu`. Undefined where the form is always open, like in setup. */
export const useAddForm = () => useContext(AddFormContext);

const buttonClass = "rounded border border-zinc-300 px-3 py-1 text-left text-sm dark:border-zinc-700";

/**
 * A page's heading with a three-dot menu that opens its add form right below (T303), so the page
 * starts with its list. The Batches page has its own, for several forms (`batch-forms.tsx`).
 */
export function AddMenu({ title, add, form, children }: { title: string; add: string; form: ReactNode; children: ReactNode }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const isTyped = useRef(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  // Next keeps a page that was left, with its state. So the menu closes, and so does a form nobody
  // typed in.
  useLayoutEffect(
    () => () => {
      setIsMenuOpen(false);
      if (!isTyped.current) setIsFormOpen(false);
    },
    [],
  );
  // Not the first box in it, so a phone's keyboard stays down.
  useEffect(() => {
    if (isFormOpen) box.current?.focus();
  }, [isFormOpen]);

  const saved = () => {
    isTyped.current = false;
  };
  const open = () => {
    setIsMenuOpen(false);
    setIsFormOpen(true);
    // Already open, e.g. from the button in an empty list.
    box.current?.focus();
  };
  const close = () => {
    saved();
    setIsFormOpen(false);
    menuButton.current?.focus();
  };
  const onTyping = () => {
    isTyped.current = true;
  };

  return (
    <AddFormContext value={{ open, close, saved }}>
      <div
        className="flex flex-col gap-2"
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !isMenuOpen) return;
          setIsMenuOpen(false);
          menuButton.current?.focus();
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <button
            ref={menuButton}
            type="button"
            aria-label={`Menu for ${title}`}
            aria-expanded={isMenuOpen}
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="size-12 rounded border border-zinc-300 text-xl dark:border-zinc-700"
          >
            <span aria-hidden>⋮</span>
          </button>
        </div>
        {isMenuOpen && (
          <button type="button" onClick={open} className={buttonClass}>
            {add}
          </button>
        )}
      </div>
      {isFormOpen && (
        <div
          ref={box}
          role="group"
          aria-label={add}
          tabIndex={-1}
          onInputCapture={onTyping}
          onChangeCapture={onTyping}
          className="scroll-mt-4 outline-none"
        >
          {form}
        </div>
      )}
      {children}
    </AddFormContext>
  );
}

/** Opens the page's add form from an empty list, so a first-time grower doesn't have to find the menu. */
export function AddButton({ children }: { children: ReactNode }) {
  const add = useAddForm();
  return (
    <button type="button" onClick={add?.open} className={`${buttonClass} self-start`}>
      {children}
    </button>
  );
}

/** Next to a form's Save, but only where the form was opened from a menu. */
export function CancelAdd({ pending }: { pending: boolean }) {
  const add = useAddForm();
  if (!add) return null;
  return (
    <button type="button" onClick={add.close} disabled={pending} className="px-4 py-2">
      Cancel
    </button>
  );
}

/** What a form says once it saved, instead of the form, with a way to add the next one. */
export function Added({ children, again, onAgain }: { children: ReactNode; again: string; onAgain: () => void }) {
  const add = useAddForm();
  const box = useRef<HTMLDivElement>(null);
  // In an effect, which only runs while this page shows: a slow save can end on another one.
  useEffect(() => {
    // The Save button that had the focus is gone.
    box.current?.focus();
    // Off the search and filters, so what was added is in the list.
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  return (
    <div ref={box} tabIndex={-1} className="flex flex-col gap-2 outline-none">
      <div role="status">{children}</div>
      <div className="flex gap-4">
        <button type="button" onClick={onAgain} className={buttonClass}>
          {again}
        </button>
        <button type="button" onClick={add?.close} className="px-4 py-2">
          Done
        </button>
      </div>
    </div>
  );
}
