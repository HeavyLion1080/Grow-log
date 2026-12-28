import { isPhenoSex, type PhenoSex } from "../../db/pheno-sex";

// Marking phenos male or female (T124). Shared by the form (browser) and the server action. No
// server-only imports.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SexedPheno = { id: string; sex: PhenoSex | null };

/** One ticked pheno as the form sends it: its ID and the sex it showed, so a stale form is refused. */
export const phenoAsShown = (p: SexedPheno) => `${p.id}:${p.sex ?? ""}`;

/** Reads what `phenoAsShown` wrote, or an error message. */
export function readPhenosAsShown(raw: string[]): SexedPheno[] | string {
  if (raw.length === 0) return "Tick at least one pheno.";
  const read = raw.map((text) => {
    const [id, sex, ...rest] = text.toLowerCase().split(":");
    const isValid = UUID.test(id) && rest.length === 0 && (sex === "" || isPhenoSex(sex));
    return isValid ? { id, sex: isPhenoSex(sex) ? sex : null } : undefined;
  });
  if (read.some((p) => !p)) return "Unknown pheno.";
  const found = read.filter((p) => p !== undefined);
  if (new Set(found.map((p) => p.id)).size !== found.length) return "Each pheno can only be ticked once.";
  return found;
}

/** Phenos with no known sex first, since those are what a grower walks the room for, then by number. */
export function bySexThenNumber<T extends { number: number; sex: PhenoSex | null }>(phenos: T[]): T[] {
  return phenos.toSorted((a, b) => Number(!!a.sex) - Number(!!b.sex) || a.number - b.number);
}

/** e.g. "4 male, 3 female, 3 not known". Leaves out what there's none of. */
export function sexCounts(phenos: { sex: PhenoSex | null }[]): string {
  const n = (sex: PhenoSex | null) => phenos.filter((p) => p.sex === sex).length;
  return [
    [n("male"), "male"],
    [n("female"), "female"],
    [n(null), "not known"],
  ]
    .filter(([count]) => count !== 0)
    .map(([count, name]) => `${count} ${name}`)
    .join(", ");
}

/** A batch that a new sex takes off the lists, or brings back. */
export type SexBatch = {
  name: string;
  /** e.g. "#3", with its strain if there are several. */
  pheno: string;
  plantCount: number;
  isMother: boolean;
  isDrying: boolean;
  /** Bringing back only: what its archive's notes were changed to since (T171), "" if taken off. */
  changedNotes?: string[];
};

const MAX_NAMED = 5;
const listed = (names: string[]) => {
  const shown = names.length > MAX_NAMED + 1 ? names.slice(0, MAX_NAMED) : names;
  const more = names.length - shown.length;
  return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ");
};
const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What to ask before archiving the batches of phenos marked as male. */
export function archiveQuestion(batches: SexBatch[], movedStarts: number): string {
  const plants = batches.reduce((sum, b) => sum + b.plantCount, 0);
  const text = [
    `This archives ${counted(batches.length, "batch", "batches")} (${counted(plants, "plant", "plants")}): ${listed(batches.map((b) => b.name))}.`,
  ];
  const mothers = batches.filter((b) => b.isMother);
  if (mothers.length > 0) {
    text.push(`${listed(mothers.map((b) => b.name))} ${mothers.length === 1 ? "is a mother" : "are mothers"}.`);
  }
  const several = [...new Set(batches.map((b) => b.pheno))].filter(
    (name) => batches.filter((b) => b.pheno === name).length > 1,
  );
  if (several.length > 0) {
    text.push(
      `${listed(several)} ${several.length === 1 ? "has" : "have"} more than one batch, and they all go.`,
    );
  }
  const drying = batches.filter((b) => b.isDrying);
  if (drying.length > 0) {
    text.push(`${listed(drying.map((b) => b.name))} ${drying.length === 1 ? "is" : "are"} drying or dried.`);
  }
  if (movedStarts > 0) {
    text.push(
      `${counted(movedStarts, "guessed start date moves", "guessed start dates move")} back to fit that day, so day counts change.`,
    );
  }
  text.push("You can still find them under Archived batches.");
  return text.join(" ");
}

/** On one line, and short enough to read in a question. */
const shortened = (notes: string) => {
  const line = notes.replaceAll(/\s+/g, " ");
  return line.length > 120 ? `${line.slice(0, 120).trim()}…` : line;
};

/** What to ask before bringing back what marking them male archived. */
export function bringBackQuestion(batches: SexBatch[]): string {
  const changed = batches.flatMap((b) => (b.changedNotes ?? []).filter(Boolean).map((notes) => ` The notes on ${b.name}'s archive now say "${shortened(notes)}".`));
  return `${listed(batches.map((b) => b.name))} ${batches.length === 1 ? "was" : "were"} archived by marking ${batches.length === 1 ? "it" : "them"} male, and ${batches.length === 1 ? "comes" : "come"} back to the list.${changed.join("")}`;
}

/**
 * What the answer to a question counts for: exactly these batches, on that day. If another phone
 * changes any of that, or the setting, the question comes back instead of saving something else.
 */
export function sexQuestionKey(
  action: "archive" | "bring back",
  batchIds: string[],
  day: string,
  movedStarts: number,
): string {
  return [action, day, movedStarts, ...batchIds.toSorted()].join(" ");
}
