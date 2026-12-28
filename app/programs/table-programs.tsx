"use client";

import { useState, useTransition } from "react";
import { KIND_NAMES } from "@/db/program-kinds";
import { AmountFields, amountState } from "../batches/water-fields";
import { amountOver } from "../batches/watering";
import { formatCalendarDay } from "../batches/format-day";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { inputClass } from "../rooms/table-fields";
import { Buttons, useSave } from "../save-form";
import { addTableProgram, changeTableAmount, takeOffProgram } from "./program-actions";
import { dueOn, type Program, type TableProgram } from "./programs";

const buttonClass = "self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
const formClass = "flex flex-col gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800";

type Props = {
  tableId: string;
  tableName: string;
  on: TableProgram[];
  /** The ones that can be picked. */
  programs: Program[];
  fedBy?: string;
};

/** The feeding and IPM programs on a table (T24), on its room's Plants page. Nothing until one is made. */
export function TablePrograms({ tableId, tableName, on, programs, fedBy }: Props) {
  const [isAdding, setIsAdding] = useState(false);
  const left = programs.filter((p) => !on.some((o) => o.programId === p.id));
  if (on.length === 0 && left.length === 0) return null;
  return (
    <div className="my-2 flex flex-col gap-2">
      {on.length > 0 && (
        <ul className="flex flex-col gap-2">
          {on.map((p) => (
            <OnTable key={p.id} p={p} />
          ))}
        </ul>
      )}
      {isAdding ? (
        <AddForm tableId={tableId} tableName={tableName} programs={left} fedBy={fedBy} onClose={() => setIsAdding(false)} />
      ) : (
        left.length > 0 && (
          <button type="button" onClick={() => setIsAdding(true)} aria-label={`Add a program to ${tableName}`} className={buttonClass}>
            Add a program
          </button>
        )
      )}
    </div>
  );
}

function OnTable({ p }: { p: TableProgram }) {
  // Empty on the server, which doesn't know which day it is here.
  const today = useToday();
  const [isOpen, setIsOpen] = useState(false);
  const due = today && dueOn(p, deviceTimeZone());
  const amount = p.amount && amountOver(p.amount, 1);
  return (
    <li className="flex flex-col gap-2 text-sm">
      <p className="wrap-anywhere">
        <span className="font-medium">{p.programName}</span> · {KIND_NAMES[p.kind]}
        {amount && ` · ${amount} each time`}
        <span className="block text-zinc-600 dark:text-zinc-400">
          Next: {p.next.name}
          {today && (due ? `, ${due <= today ? `due ${due === today ? "today" : `since ${formatCalendarDay(due)}`}` : formatCalendarDay(due)}` : ", once something grows here")}
        </span>
      </p>
      {isOpen ? (
        <ChangeForm p={p} onClose={() => setIsOpen(false)} />
      ) : (
        <button type="button" onClick={() => setIsOpen(true)} aria-label={`Change ${p.programName} on ${p.tableName}`} className={buttonClass}>
          Change
        </button>
      )}
    </li>
  );
}

function ChangeForm({ p, onClose }: { p: TableProgram; onClose: () => void }) {
  const [amount, setAmount] = useState(() => amountState(p.amount));
  const { error, pending, submit } = useSave(changeTableAmount, onClose);
  const [offError, setOffError] = useState<string>();
  const [offPending, startOff] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("id", p.id);
        submit(data);
      }}
      className={formClass}
    >
      <AmountFields value={amount} onChange={setAmount} label="How much each time? (optional)" plants={p.batches.reduce((n, b) => n + b.plantCount, 0)} />
      <Buttons error={error} pending={pending || offPending} onClose={onClose} />
      <div className="flex flex-col items-start gap-1">
        <button
          type="button"
          disabled={pending || offPending}
          onClick={() =>
            startOff(async () => {
              try {
                setOffError((await takeOffProgram(p.id)).error);
              } catch {
                setOffError("Couldn't reach the app. Check the connection and try again.");
              }
            })
          }
          className="px-3 text-red-600"
        >
          {offPending ? "Saving…" : `Take it off ${p.tableName}`}
        </button>
        {offError && !offPending && (
          <p role="alert" className="text-red-600">
            {offError}
          </p>
        )}
        <p className="text-xs text-zinc-500">What it logged stays. Put back on later, it starts at step 1.</p>
      </div>
    </form>
  );
}

function AddForm({ tableId, tableName, programs, fedBy, onClose }: Omit<Props, "on"> & { onClose: () => void }) {
  const today = useToday();
  // Kept until it saves. Something changed after an error gets a new ID, so it's never taken as saved.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [programId, setProgramId] = useState(programs.length === 1 ? programs[0].id : "");
  const [amount, setAmount] = useState(() => amountState());
  const { error, pending, submit } = useSave(addTableProgram, onClose);
  const kind = programs.find((p) => p.id === programId)?.kind;
  return (
    <form
      onChange={() => {
        if (error) setId(crypto.randomUUID());
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("id", id);
        data.set("tableId", tableId);
        submit(data);
      }}
      className={formClass}
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Program for {tableName}</span>
        <select name="programId" required value={programId} onChange={(e) => setProgramId(e.target.value)} className={inputClass}>
          <option value="">Pick one</option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {kind === "feeding" && fedBy && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {tableName} is on {fedBy}. This program is for feeding by hand: Done logs a watering, not a fill.
        </p>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">First step on</span>
        <input name="startsOn" type="date" required defaultValue={today || undefined} key={today} className={`${inputClass} self-start`} />
      </label>
      <AmountFields value={amount} onChange={setAmount} label="How much each time? (optional)" />
      <Buttons error={error} pending={pending} onClose={onClose} />
    </form>
  );
}
