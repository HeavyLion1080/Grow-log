// Plain constants, safe to import from client components (no Drizzle imports).

/** What a program is for (T24). */
export const PROGRAM_KINDS = ["feeding", "pest"] as const;
export type ProgramKind = (typeof PROGRAM_KINDS)[number];
export const KIND_NAMES: Record<ProgramKind, string> = { feeding: "Feeding", pest: "IPM" };

/** The same limits as the checks on `programs` and `program_steps`. */
export const MAX_PROGRAM_NAME = 60;
export const MAX_STEP_NAME = 100;
export const MAX_STEP_DAYS = 60;
export const MAX_FLOWER_DAY = 200;
