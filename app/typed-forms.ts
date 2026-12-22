// Which forms on a page hold typing that wasn't saved, so a reload on return can wait (T156).
// Plain functions over DOM-like objects, so they're tested without a browser.

type Field = {
  type?: string;
  value?: string;
  defaultValue?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  options?: ArrayLike<{ selected: boolean; defaultSelected: boolean }>;
};

/** A form that was typed in, as far as the page can tell. */
export type TypedForm = { isConnected: boolean; elements: ArrayLike<object> };

/**
 * True if the field is as the page drew it. Only works for fields the page doesn't control: React
 * keeps a controlled field's default equal to its value, so it always looks untouched.
 */
function isUntouched(element: object): boolean {
  const field = element as Field;
  if (field.type === "checkbox" || field.type === "radio") {
    return field.checked === field.defaultChecked;
  }
  if (field.options) {
    return Array.from(field.options).every((o) => o.selected === o.defaultSelected);
  }
  return field.value === field.defaultValue;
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
