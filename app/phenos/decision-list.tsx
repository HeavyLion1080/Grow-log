"use client";

import { DECISION_NAMES, type Decision } from "@/db/pheno-decisions";
import { useState } from "react";
import { Buttons, useSave } from "../save-form";
import { formatDay } from "../batches/format-day";
import { useToday } from "../batches/use-today";
import { takeBackDecision } from "./actions";

export type DecisionRow = {
  id: string;
  decision: Decision;
  isTakenBack: boolean;
  /** Only the last one that counts can be taken back. */
  isLast: boolean;
  isKeptBefore: boolean;
  reason: string | null;
  notes: string | null;
  createdAt: Date;
};

/** Every time a pheno was picked or dropped, newest first, with the reason (T71). One taken back is hidden like a voided event (T256). */
export function DecisionList({ decisions }: { decisions: DecisionRow[] }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const [showsTakenBack, setShowsTakenBack] = useState(false);
  const takenBack = decisions.filter((d) => d.isTakenBack).length;
  return (
    <>
    {takenBack > 0 && (
      <button type="button" onClick={() => setShowsTakenBack(!showsTakenBack)} className="self-start text-sm underline">
        {showsTakenBack ? "Hide" : "Show"} fixes ({takenBack})
      </button>
    )}
    <ol className="flex flex-col gap-3">
      {decisions.filter((d) => showsTakenBack || !d.isTakenBack).map((d) => (
        <li key={d.id} className="border-l-2 border-zinc-300 pl-3 text-sm dark:border-zinc-700">
          <div className={d.isTakenBack ? "text-zinc-500 line-through" : undefined}>
          <span className="font-medium">{DECISION_NAMES[d.decision]}</span>
          {today && ` · ${formatDay(d.createdAt)}`}
          {d.reason && ` · ${d.reason}`}
          {d.notes && <p className="whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">{d.notes}</p>}
          {d.isKeptBefore && <p className="text-zinc-500">It was a keeper before this, without a date or reason.</p>}
          </div>
          {d.isTakenBack && <p className="text-zinc-500">Taken back, a mistake</p>}
          {d.isLast && <TakeBack decisionId={d.id} />}
        </li>
      ))}
    </ol>
    </>
  );
}

function TakeBack({ decisionId }: { decisionId: string }) {
  const [isAsking, setIsAsking] = useState(false);
  const { error, pending, submit } = useSave(() => takeBackDecision(decisionId), () => setIsAsking(false));
  if (!isAsking) {
    return (
      <button type="button" onClick={() => setIsAsking(true)} className="underline">
        Made by mistake
      </button>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }} className="flex flex-col gap-2 pt-1">
      <p>Take it back? The pheno is what it was before, and this no longer counts.</p>
      <Buttons error={error} pending={pending} label="Take it back" onClose={() => setIsAsking(false)} />
    </form>
  );
}
