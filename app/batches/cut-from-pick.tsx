import { mothersOf, type MotherOption } from "./mothers";
import { MAX_PLAIN_CHOICES, SearchPick } from "./search-pick";

/** Which batch clones were cut from (T63). Optional, and nothing at all if the pheno has no other batch. */
export function CutFromPick({
  mothers,
  phenoId,
  value,
  onPick,
}: {
  mothers: MotherOption[];
  phenoId: string;
  value: string;
  onPick: (id: string) => void;
}) {
  const choices = mothersOf(mothers, phenoId).map((m) => ({
    value: m.id,
    label: `${m.label}${m.isMother ? ", mother" : ""}${m.isGone ? ", archived or split" : ""}`,
  }));
  if (choices.length === 0) return null;
  if (choices.length > MAX_PLAIN_CHOICES) {
    return (
      <SearchPick
        // Starts over with the pheno, so a half-typed label doesn't stay.
        key={phenoId}
        label="Cut from (optional)"
        all="Not known"
        value={value || undefined}
        choices={choices}
        onPick={(id) => onPick(id ?? "")}
      />
    );
  }
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">Cut from (optional)</span>
      <select
        autoComplete="off"
        value={value}
        onChange={(e) => onPick(e.target.value)}
        className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
      >
        <option value="">Not known</option>
        {choices.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </select>
    </label>
  );
}
