"use client";

import { useState } from "react";
import { formatCalendarDay } from "../batches/format-day";
import { useToday } from "../batches/use-today";
import { RemoveButton } from "../rooms/remove-button";
import { Buttons, useSave } from "../save-form";
import { removeChore, saveChore } from "./actions";
import { choreDue, everyText, MAX_CHORE_DAYS, MAX_CHORE_NAME, type Chore } from "./chores";

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const buttonClass = "self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
const IDEAS = ["Calibrate pH pen", "Calibrate EC meter", "Clean the floor", "Clean the dehumidifier filter", "Change sticky traps", "Water the mothers", "Take clones"];

/** A room's repeating chores and the form to add or change one (T239). They're ticked on the Today page. */
export function RoomChores({ roomId, chores }: { roomId: string; chores: Chore[] }) {
  const today = useToday();
  // The chore being changed, or "new".
  const [open, setOpen] = useState<string>();
  if (!today) return null;
  const close = () => setOpen(undefined);
  return (
    <div className="flex flex-col gap-3">
      {chores.length === 0 && open !== "new" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Jobs that come back, e.g. calibrating the pH pen every 14 days. They show on Today when they&apos;re due.</p>
      )}
      {chores.length > 0 && (
        <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
          {chores.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 py-2">
              {open === c.id ? (
                <ChoreForm roomId={roomId} chore={c} today={today} onClose={close} />
              ) : (
                <>
                  <p className="wrap-anywhere">
                    <span className="font-medium">{c.name}</span>, {everyText(c.everyDays)}
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    Next {formatCalendarDay(choreDue(c))}
                    {c.last && ` · last ${c.last.isSkipped ? "skipped" : "done"} ${formatCalendarDay(c.last.day)}`}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" aria-label={`Change ${c.name}`} onClick={() => setOpen(c.id)} className={buttonClass}>
                      Change
                    </button>
                    <RemoveButton what="chore" confirmText={`"${c.name}" won't show on Today anymore.`} remove={() => removeChore(c.id)} />
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {open === "new" ? (
        <ChoreForm roomId={roomId} today={today} onClose={close} />
      ) : (
        <button type="button" onClick={() => setOpen("new")} className={buttonClass}>
          Add a chore
        </button>
      )}
    </div>
  );
}

function ChoreForm({ roomId, chore, today, onClose }: { roomId: string; chore?: Chore; today: string; onClose: () => void }) {
  // Kept until it saves, so sending it again after a lost connection saves it once.
  const [id] = useState(() => chore?.id ?? crypto.randomUUID());
  const { error, pending, submit } = useSave(saveChore, onClose);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("id", id);
        data.set("roomId", roomId);
        if (!chore) data.set("isNew", "yes");
        submit(data);
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Chore</span>
        <input name="name" required maxLength={MAX_CHORE_NAME} list="chore-ideas" autoComplete="off" defaultValue={chore?.name} className={inputClass} />
        <datalist id="chore-ideas">
          {IDEAS.map((idea) => (
            <option key={idea} value={idea} />
          ))}
        </datalist>
      </label>
      <label className="flex items-center gap-2 text-sm">
        Every
        <input name="everyDays" type="number" inputMode="numeric" min={1} max={MAX_CHORE_DAYS} required defaultValue={chore?.everyDays ?? 7} className={`${inputClass} w-20`} />
        days
      </label>
      {!chore && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">First due</span>
          <input name="firstDay" type="date" required defaultValue={today} className={`${inputClass} self-start`} />
          <span className="text-xs text-zinc-500">After that it counts from the day you really did it.</span>
        </label>
      )}
      <Buttons error={error} pending={pending} onClose={onClose} />
    </form>
  );
}
