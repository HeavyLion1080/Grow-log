"use client";

import { useState, type ComponentProps } from "react";
import type { RoomOption } from "../batches/batch-form";
import { KeepInView } from "../batches/form-bar";
import { FlipForm } from "./flip-form";
import { RunBatchesForm, type PickBatch } from "./run-batches-form";

type Form = "flip" | "add" | "takeOut";

/** A run's buttons. One form is open at a time, and what it saved stays on the page. */
export function RunActions({
  runId,
  canFlip,
  canAdd,
  inRun,
  inOtherRuns,
  rooms,
  ...flip
}: {
  runId: string;
  canFlip: PickBatch[];
  canAdd: PickBatch[];
  inRun: PickBatch[];
  inOtherRuns: number;
  rooms: RoomOption[];
} & Pick<ComponentProps<typeof FlipForm>, "autoflowers" | "sameRooms">) {
  const [open, setOpen] = useState<Form>();
  const [saved, setSaved] = useState<string>();
  const onClose = (text?: string) => {
    setOpen(undefined);
    setSaved(text);
  };
  const button = (form: Form, text: string) => (
    <button
      type="button"
      onClick={() => {
        setSaved(undefined);
        setOpen(form);
      }}
      className="min-h-12 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
    >
      {text}
    </button>
  );

  if (open === "flip") {
    return <FlipForm runId={runId} batches={canFlip} rooms={rooms} onClose={onClose} {...flip} />;
  }
  if (open) {
    return (
      <RunBatchesForm
        key={open}
        runId={runId}
        change={open}
        batches={open === "add" ? canAdd : inRun}
        inOtherRuns={open === "add" ? inOtherRuns : 0}
        rooms={rooms}
        onClose={onClose}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {saved && (
        <KeepInView>
          <p role="status" className="text-sm text-green-700">
            {saved}
          </p>
        </KeepInView>
      )}
      <div className="flex flex-wrap gap-2">
        {canFlip.length > 0 && button("flip", "Flip run")}
        {button("add", "Add batches")}
        {inRun.length > 0 && button("takeOut", "Take out")}
      </div>
    </div>
  );
}
