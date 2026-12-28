import { batchCount } from "./batches/batch-count";
import { isDue } from "./batches/follow-ups";
import { groupWaiting, type WaitingItem } from "./today/waiting";

/** A room with a male or a herm among batches in flower (T292). */
export type PollenRoom = { id: string; name: string; males: number; herms: number };
export type WarningLine = { key: string; href: string; text: string; isRed: boolean };

/**
 * What Home's warning box holds (T303), the red ones first: trainings waiting for a response and
 * problems open, counted like Today's list, the same one on the same day once. Then rooms with
 * pollen, and mothers of phenos the grower dropped or unmarked, so they aren't kept by mistake (T73).
 */
export function warningLines(
  { waiting, pollen, letGoCount }: { waiting: WaitingItem[]; pollen: PollenRoom[]; letGoCount: number },
  { today, timeZone }: { today: string; timeZone: string },
): WarningLine[] {
  const due = waiting.filter((i) => isDue(i, today, timeZone));
  const count = (kind: WaitingItem["kind"], what: string): WarningLine[] => {
    const groups = groupWaiting(due.filter((i) => i.kind === kind), timeZone);
    if (groups.length === 0) return [];
    const on = new Set(groups.flatMap((g) => g.items.map((i) => i.batchId))).size;
    const text = `${groups.length} ${kind}${groups.length === 1 ? "" : "s"}${on > 1 ? ` on ${batchCount(on)}` : ""} ${what}`;
    return [{ key: kind, href: "/today#waiting", text, isRed: true }];
  };
  return [
    ...count("training", "waiting for a response"),
    ...count("problem", "open"),
    ...pollen.map(({ id, name, males, herms }) => {
      const what = [
        males > 0 && `${males} male ${males === 1 ? "batch" : "batches"}`,
        herms > 0 && `${herms} hermed ${herms === 1 ? "batch" : "batches"}`,
      ].filter(Boolean);
      return {
        key: id,
        href: `/rooms/${id}/plants`,
        text: `${what.join(" and ")} in ${name}, with batches in flower`,
        isRed: false,
      };
    }),
    ...(letGoCount > 0
      ? [
          {
            key: "mothers",
            href: "/batches?mothers=only&keepers=dropped",
            text: `${letGoCount} ${letGoCount === 1 ? "mother" : "mothers"} of a pheno you no longer keep`,
            isRed: false,
          },
        ]
      : []),
  ];
}

/** "3 warnings, pollen in Flower 1": pollen is named, since a grower acts on it right away. */
export function warningBoxText(lines: WarningLine[], pollen: PollenRoom[]): string {
  const where = pollen.length === 0 ? "" : `, pollen in ${pollen.length === 1 ? pollen[0].name : `${pollen.length} rooms`}`;
  return `${lines.length} ${lines.length === 1 ? "warning" : "warnings"}${where}`;
}
