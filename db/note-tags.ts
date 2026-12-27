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

/** The same limit as the table's check. */
export const MAX_TAG_NAME = 30;
