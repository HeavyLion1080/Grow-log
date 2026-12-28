"use client";

import { formatDay } from "@/app/batches/format-day";

/** Something logged on a batch that a photo can go with (T335). `id` is its first version, `eventId` how it stands now. */
export type About = { id: string; eventId: string; text: string; occurredAt: Date; isProblem: boolean };

/** Problems first, since those are what gets a photo most. */
export function AboutSelect({ about, defaultValue = "", disabled }: { about: About[]; defaultValue?: string; disabled?: boolean }) {
  if (about.length === 0) return null;
  const group = (label: string, some: About[]) =>
    some.length > 0 && (
      <optgroup label={label}>
        {some.map((a) => (
          <option key={a.id} value={a.id}>{a.text} · {formatDay(a.occurredAt)}</option>
        ))}
      </optgroup>
    );
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">Goes with (optional)</span>
      <select name="eventId" defaultValue={defaultValue} disabled={disabled} className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900">
        <option value="">Nothing, just the day</option>
        {group("Problems", about.filter((a) => a.isProblem))}
        {group("Everything else", about.filter((a) => !a.isProblem))}
      </select>
    </label>
  );
}
