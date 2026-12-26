"use client";

import { useRef, useState, type FormEvent, type RefObject } from "react";

/**
 * Lets a picker made of buttons still be a normal field of its form (T205, T100). A real dropdown
 * with the same choices stays in the form, hidden, and a pick sets it and fires its `change` event.
 * So everything that goes by the form's fields keeps working by itself: what's sent, "required", a
 * question or warning that goes away when something changes, and noticing unsaved picks
 * (`app/typed-forms.ts`).
 *
 * `boxRef` goes on the picker. If nothing is picked on Save, `isMissing` is true, and the picker is
 * scrolled to if it's the first field that's wrong. The browser's own message can't show on a
 * hidden field.
 */
export function useHiddenSelect(boxRef: RefObject<HTMLElement | null>) {
  const selectRef = useRef<HTMLSelectElement>(null);
  const [isMissing, setIsMissing] = useState(false);

  /** Picks a value, or "" for nothing. Does nothing if it's already picked, like a real dropdown. */
  function pick(value: string) {
    const select = selectRef.current;
    if (!select || select.value === value) return;
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    if (value) setIsMissing(false);
  }

  function onInvalid(e: FormEvent<HTMLSelectElement>) {
    e.preventDefault();
    setIsMissing(true);
    const isWrong = (field: Element) =>
      (field instanceof HTMLInputElement ||
        field instanceof HTMLSelectElement ||
        field instanceof HTMLTextAreaElement) &&
      field.willValidate &&
      !field.validity.valid;
    if (Array.from(e.currentTarget.form?.elements ?? []).find(isWrong) !== e.currentTarget) return;
    // After the browser went to the next field that's wrong, if there is one.
    setTimeout(() => {
      boxRef.current?.querySelector("button")?.focus({ preventScroll: true });
      boxRef.current?.scrollIntoView({ block: "center" });
    });
  }

  return { selectRef, isMissing, pick, onInvalid };
}

type Props = {
  selectRef: RefObject<HTMLSelectElement | null>;
  onInvalid: (e: FormEvent<HTMLSelectElement>) => void;
  name?: string;
  value: string;
  choices: { value: string }[];
  disabled?: boolean;
  onPick: (value: string) => void;
};

export function HiddenSelect({
  selectRef,
  onInvalid,
  name,
  value,
  choices,
  disabled,
  onPick,
}: Props) {
  return (
    <select
      ref={selectRef}
      hidden
      name={name}
      required
      disabled={disabled}
      // A browser that fills in the form again on Back wouldn't tell React.
      autoComplete="off"
      value={value}
      onChange={(e) => onPick(e.target.value)}
      onInvalid={onInvalid}
    >
      <option value="" />
      {choices.map((c) => (
        <option key={c.value} value={c.value} />
      ))}
    </select>
  );
}
