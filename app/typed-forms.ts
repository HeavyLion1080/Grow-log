// Which forms on a page hold typing that wasn't saved, so a reload on return can wait (T156).
// Plain functions over DOM-like objects, so they're tested without a browser.

type Field = {
  type?: string;
  value?: string;
  defaultValue?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  options?: ArrayLike<{ selected: boolean; defaultSelected: boolean; disabled?: boolean }>;
};

/** A form that was typed in, as far as the page can tell. */
export type TypedForm = { isConnected: boolean; elements: ArrayLike<object> };

/**
 * True if the field is as the page drew it. Text, number and date boxes the page controls always
 * look untouched, since React keeps their default equal to their value.
 */
function isUntouched(element: object): boolean {
  const field = element as Field;
  if (field.type === "checkbox" || field.type === "radio") {
    return field.checked === field.defaultChecked;
  }
  if (field.options) {
    const options = Array.from(field.options);
    // A list drawn without a default, like "Pick a zone", starts on its first choice, which the
    // browser doesn't mark as the default. Without this, a form that was only reset after a save,
    // like Add batch, would count as typed in for good (T167).
    if (!options.some((o) => o.defaultSelected)) {
      const first = options.find((o) => !o.disabled);
      return !first || first.selected;
    }
    return options.every((o) => o.selected === o.defaultSelected);
  }
  // Buttons are in a form's fields too, with a value but no default, and can't be typed in.
  return field.defaultValue === undefined || field.value === field.defaultValue;
}

/**
 * The forms that still hold typing: the ones typed in that are still on the page and still have a
 * field that differs from how it was drawn. A form closed after a save, a weighing screen row that
 * was weighed, or a box typed in and cleared again no longer counts.
 */
export function stillTyped<T extends TypedForm>(forms: Iterable<T>): T[] {
  return [...forms].filter(
    (form) => form.isConnected && Array.from(form.elements).some((f) => !isUntouched(f)),
  );
}
