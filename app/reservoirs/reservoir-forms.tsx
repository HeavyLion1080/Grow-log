"use client";

import { useState, useTransition } from "react";
import { formatCalendarDay, formatDayTime } from "../batches/format-day";
import { dayIn } from "../batches/event-time";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { removeReading } from "../rooms/reading-actions";
import { readingAgeText } from "../rooms/readings";
import { RemoveButton } from "../rooms/remove-button";
import { targetsKey } from "../rooms/targets";
import { inputClass } from "../rooms/table-fields";
import { type ReservoirState, saveFeeding, saveReservoir } from "./reservoir-actions";
import { type Feeding, feedingNow, type Reservoir, reservoirValues, type WaterReading, waterText } from "./reservoirs";

const buttonClass = "self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";

/** Sends a form, and keeps what was typed if it doesn't save. */
function useSave(save: (data: FormData) => Promise<ReservoirState>, onSaved: () => void) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const submit = (data: FormData) =>
    startTransition(async () => {
      try {
        const result = await save(data);
        setError(result.error);
        // In a transition of its own, so the form closes together with the page's new data.
        if (result.ok) startTransition(onSaved);
      } catch {
        setError("Couldn't save. Check the connection and try again.");
      }
    });
  return { error, pending, submit };
}

function Buttons({ error, pending, onClose }: { error?: string; pending: boolean; onClose: () => void }) {
  return (
    <>
      {error && !pending && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </>
  );
}

/** "Add reservoir", or "Edit" for one, that opens the form for its name and size. */
export function ReservoirForm({ reservoir }: { reservoir?: Reservoir }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className={buttonClass}>
        {reservoir ? "Edit name and size" : "Add reservoir"}
      </button>
    );
  }
  return <NameAndSize reservoir={reservoir} onClose={() => setIsOpen(false)} />;
}

function NameAndSize({ reservoir, onClose }: { reservoir?: Reservoir; onClose: () => void }) {
  // As it was when the form opened. The page can load a newer one while it's open.
  const [opened] = useState(reservoir);
  // Kept until it saves. Something changed after an error gets a new ID, so it's never taken as saved.
  const [newId, setNewId] = useState(() => crypto.randomUUID());
  const { error, pending, submit } = useSave(saveReservoir, onClose);
  return (
    <form
      onChange={() => {
        if (error) setNewId(crypto.randomUUID());
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("id", opened?.id ?? newId);
        if (opened) data.set("opened", reservoirValues(opened));
        submit(data);
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Reservoir name</span>
        <input name="name" required autoComplete="off" placeholder="Reservoir 1" defaultValue={opened?.name} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Size in gallons (optional)</span>
        <input
          name="gallons"
          inputMode="decimal"
          autoComplete="off"
          placeholder="50"
          defaultValue={opened?.capacityGallons ?? undefined}
          className={`${inputClass} w-32`}
        />
      </label>
      <Buttons error={error} pending={pending} onClose={onClose} />
    </form>
  );
}

const NOT_CHANGED =
  "You didn't tick or untick a table, so there's nothing to save. To fix a start day, untick the table from the day it started and save, then tick it again from the right day.";

type TableRow = { id: string; name: string; room: string };
type FedProps = { reservoirId: string; tables: TableRow[]; feeding: Feeding[]; names: Record<string, string>; canChange: boolean };

/** The tables a reservoir feeds, and the form to change them. */
export function TablesFed({ canChange, ...props }: FedProps) {
  const [isOpen, setIsOpen] = useState(false);
  const now = feedingNow(props.feeding);
  const fed = props.tables.filter((t) => now.get(t.id)?.reservoirId === props.reservoirId);
  if (isOpen) return <TablesForm {...props} onClose={() => setIsOpen(false)} />;
  return (
    <div className="flex flex-col gap-2">
      {fed.length === 0 ? (
        <p className="text-sm text-zinc-500">No tables yet.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {fed.map((t) => (
            <li key={t.id}>
              {t.room} · {t.name}, since {formatCalendarDay(now.get(t.id)!.fromDay)}
            </li>
          ))}
        </ul>
      )}
      {canChange && (
        <button type="button" onClick={() => setIsOpen(true)} className={buttonClass}>
          {fed.length === 0 ? "Pick tables" : "Change tables"}
        </button>
      )}
    </div>
  );
}

function TablesForm({ reservoirId, tables, feeding, names, onClose }: Omit<FedProps, "canChange"> & { onClose: () => void }) {
  // As it was when the form opened, so a change on another phone is noticed.
  const [opened] = useState(() => ({ key: targetsKey(feeding), now: feedingNow(feeding) }));
  const [nothing, setNothing] = useState(false);
  const today = useToday();
  const { error, pending, submit } = useSave(saveFeeding, onClose);
  const byRoom = [...new Set(tables.map((t) => t.room))];
  if (!today) return null;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const ticked = new Set(data.getAll("table"));
        const isSame = tables.every((t) => ticked.has(t.id) === (opened.now.get(t.id)?.reservoirId === reservoirId));
        setNothing(isSame);
        if (isSame) return;
        data.set("reservoirId", reservoirId);
        data.set("opened", opened.key);
        data.set("timeZone", deviceTimeZone());
        submit(data);
      }}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
    >
      {tables.length === 0 && <p className="text-sm">There are no tables yet. Add a room on the Rooms page first.</p>}
      {byRoom.map((room) => (
        <fieldset key={room} className="flex flex-col">
          <legend className="text-sm font-medium">{room}</legend>
          {tables
            .filter((t) => t.room === room)
            .map((t) => {
              const by = opened.now.get(t.id)?.reservoirId;
              return (
                <label key={t.id} className="flex min-h-11 items-start gap-2 py-3 text-sm">
                  <input type="checkbox" name="table" value={t.id} defaultChecked={by === reservoirId} />
                  <span>
                    {t.name}
                    {by && by !== reservoirId && <span className="text-zinc-500"> (now {names[by]})</span>}
                  </span>
                </label>
              );
            })}
        </fieldset>
      ))}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">From</span>
        <input name="fromDay" type="date" required max={today} defaultValue={today} className={`${inputClass} self-start`} />
        <span className="text-xs text-zinc-500">
          The first day, only for the tables you tick or untick now. A table can have one reservoir, so ticking one moves
          it over.
        </span>
      </label>
      <Buttons error={nothing ? NOT_CHANGED : error} pending={pending} onClose={onClose} />
    </form>
  );
}

/**
 * A reservoir's newest reading. From 2 days back it says how old it is, like a room's (T175). If only
 * the pH was checked again, the last EC shows too, with its own time.
 */
export function LatestWater({ reading, withEc }: { reading?: WaterReading; withEc?: WaterReading }) {
  const today = useToday();
  if (!today) return null;
  if (!reading) return <p className="text-sm text-zinc-500">No readings yet.</p>;
  const age = readingAgeText(dayIn(deviceTimeZone(), reading.takenAt), today);
  return (
    <p className={`text-sm ${age ? "text-zinc-500" : "text-zinc-600 dark:text-zinc-400"}`}>
      Latest: {waterText(reading)}, {formatDayTime(reading.takenAt)}
      {age && ` ${age}`}
      {withEc && withEc.id !== reading.id && (
        <>
          <br />
          Last EC: {withEc.ec}, {formatDayTime(withEc.takenAt)}
        </>
      )}
    </p>
  );
}

/** A reservoir's readings, newest first, each with a Remove button. */
export function WaterList({ readings }: { readings: WaterReading[] }) {
  // The times follow the device, which the server doesn't know.
  const today = useToday();
  if (!today || readings.length === 0) return null;
  return (
    <ul className="flex flex-col divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
      {readings.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-2 py-1">
          <span>
            <span className="font-medium">{waterText(r)}</span>
            <br />
            {formatDayTime(r.takenAt)}
          </span>
          <RemoveButton
            what="reading"
            confirmText="It's hidden, not deleted, and can be typed again."
            remove={() => {
              const data = new FormData();
              data.set("id", r.id);
              return removeReading(data);
            }}
          />
        </li>
      ))}
    </ul>
  );
}
