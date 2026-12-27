import type { Stage } from "./batch-status";
import { stillMatters, type OpenItem } from "./follow-ups";
import { tagClass } from "./tag-class";

/** A batch's open problems next to its stage, e.g. "Thrips" (T116), until they're dealt with. */
export function ProblemTags({ items, stage }: { items: OpenItem[]; stage?: Stage }) {
  const names = new Set(items.filter((i) => i.kind === "problem" && stillMatters(i, stage)).map((i) => i.name));
  return [...names].map((name) => (
    <span key={name} className={`${tagClass} text-red-700 dark:text-red-400`}>
      {name}
    </span>
  ));
}
