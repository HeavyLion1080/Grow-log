"use client";

import { useState } from "react";
import { deviceTimeZone } from "@/app/batches/use-today";
import { Buttons, useSave } from "@/app/save-form";
import { fixDetails } from "../actions";
import { Grams } from "../dry-inputs";
import { extractTitle, extractYields, isExtract, MADE, type Extract } from "../extracts";
import { formatDay } from "../format-day";
import { LogExtract } from "../log-event-form";
import type { ProfileEvent } from "../../phenos/pheno-profile";

type Event = Pick<ProfileEvent, "id" | "type" | "occurredAt" | "weightGrams" | "outGrams" | "aspect">;

/** Hash and rosin made from the batch (T126), and the forms for a new wash or press. Only once it's cut. */
export function Extracts({ batchId, events }: { batchId: string; events: Event[] }) {
  const made = events.filter((e) => isExtract(e.type));
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Hash and rosin</h2>
      {extractYields(made).map(({ name, percent, times }) => (
        <p key={name} className="text-sm">
          <span className="font-medium">{name}: {percent}</span>
          {times > 1 && ` over ${times} times`}
        </p>
      ))}
      {made.length > 0 && (
        <ul className="flex flex-col gap-2 text-sm">
          {made.map((e) => (
            <li key={e.id} className="flex flex-col items-start gap-1">
              <span suppressHydrationWarning>{formatDay(e.occurredAt)} · {extractTitle(e)}</span>
              {e.outGrams === null && <AddMade batchId={batchId} event={e} />}
            </li>
          ))}
        </ul>
      )}
      <LogExtract batchId={batchId} />
    </section>
  );
}

/** The hash or rosin is weighed days after, so it goes on the wash or press it's from. */
function AddMade({ batchId, event }: { batchId: string; event: Event }) {
  const [isOpen, setIsOpen] = useState(false);
  const { error, pending, submit } = useSave(fixDetails, () => setIsOpen(false));
  const what = MADE[event.type as Extract];
  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className="underline">
        Add the {what} weight
      </button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("batchId", batchId);
        data.set("eventId", event.id);
        data.set("dryWeight", String(event.weightGrams));
        data.set("madeFrom", String(event.aspect));
        data.set("timeZone", deviceTimeZone());
        submit(data);
      }}
      className="flex flex-col gap-2"
    >
      <Grams name="made" label={what === "hash" ? "Dry hash" : "Rosin"} required />
      <Buttons error={error} pending={pending} onClose={() => setIsOpen(false)} />
    </form>
  );
}
