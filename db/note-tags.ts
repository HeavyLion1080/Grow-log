// The ready-made tags for notes (T61), added by the migration that made the table. They're only a
// start: each can be renamed or hidden. Their IDs are fixed, so T116 can tell which tag is about
// pests whatever it's called by then. Never change one.
export const READY_TAGS = [
  { id: "7a600000-0000-4000-8000-000000000001", name: "Pest" },
  { id: "7a600000-0000-4000-8000-000000000002", name: "Disease" },
  { id: "7a600000-0000-4000-8000-000000000003", name: "Deficiency" },
  { id: "7a600000-0000-4000-8000-000000000004", name: "IPM / spray" },
  { id: "7a600000-0000-4000-8000-000000000005", name: "Feeding" },
  { id: "7a600000-0000-4000-8000-000000000006", name: "Training" },
  { id: "7a600000-0000-4000-8000-000000000007", name: "Environment" },
  { id: "7a600000-0000-4000-8000-000000000008", name: "Equipment" },
] as const;

/**
 * The ready-made tag a problem or training is listed under on the Notes page (T116, T27). Found by its
 * ID, since its name can be changed. It's never saved on the event.
 */
export function readyTagOf({ type, aspect }: { type: string; aspect?: string | null }): string[] {
  // Fed or only watered (T117).
  if (type === "watered") return [READY_TAGS[4].id];
  const index = { pest: 0, disease: 1, deficiency: 2, toxicity: 4 }[aspect ?? ""] ?? (type === "note" ? -1 : 5);
  return index < 0 ? [] : [READY_TAGS[index].id];
}

/** The same limit as the table's check. */
export const MAX_TAG_NAME = 30;
