import { MAX_TAG_NAME } from "../../db/note-tags";

// A note's tags (T61). Shared by the forms (browser), the server actions and their tests.

export type Tag = {
  id: string;
  name: string;
  /** No longer offered, but old notes keep it. */
  isHidden: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isId = (value: string) => UUID.test(value);

/** A tag's name as it's saved: no double spaces, so "White  fly" isn't a second "White fly". */
export function readTagName(value: FormDataEntryValue | null): string {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function tagNameError(name: string): string | undefined {
  if (!name) return "Type a name for the tag.";
  if (name.length > MAX_TAG_NAME) return `A tag's name can't be longer than ${MAX_TAG_NAME} characters.`;
  return undefined;
}

/** The tags ticked in a form: each once, sorted, so the same ones always compare the same. */
export function readTagIds(formData: FormData): string[] {
  return [...new Set(formData.getAll("tagId").map((id) => String(id).toLowerCase()))].sort();
}

/** True if both have the same tags, whatever their order. */
export function sameTags(a: readonly string[] = [], b: readonly string[] = []): boolean {
  const ids = new Set(a);
  return ids.size === new Set(b).size && b.every((id) => ids.has(id));
}

/** Why a note can't be saved with these tags, or undefined. It can keep a hidden one it `had`. */
export function tagsError(
  tagIds: readonly string[],
  tags: readonly Pick<Tag, "id" | "name" | "isHidden">[],
  had: readonly string[] = [],
): string | undefined {
  for (const id of tagIds) {
    const tag = tags.find((t) => t.id === id);
    if (!tag) return "One of the tags doesn't exist. Reload the page and try again.";
    if (tag.isHidden && !had.includes(id)) {
      return `The tag "${tag.name}" was hidden since the form opened. Untick it, or bring it back on the Notes page.`;
    }
  }
  return undefined;
}

/** Names in the order they're shown, e.g. "Feeding, Pest". */
export function tagNames(tagIds: readonly string[], names: ReadonlyMap<string, string>): string[] {
  return tagIds
    .flatMap((id) => names.get(id) ?? [])
    .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}
