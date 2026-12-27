"use client";

import { FollowUp } from "../follow-up-form";
import type { OpenItem } from "../follow-ups";
import { useToday } from "../use-today";

/** The batch's trainings with no response yet, and problems not dealt with (T27, T116). */
export function OpenItems({ batchId, items }: { batchId: string; items: OpenItem[] }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  if (items.length === 0 || !today) return null;
  const trainings = items.filter((i) => i.kind === "training").length;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">
        Waiting <span className="text-red-700 dark:text-red-400">{items.length}</span>
      </h2>
      {trainings > 0 && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Fill in how it responded once you can see it.
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li key={item.eventId} className="flex flex-col gap-1">
            <FollowUp items={[{ ...item, batchId }]} />
          </li>
        ))}
      </ul>
    </section>
  );
}
