"use client";

import { useState } from "react";
import { MAX_HUNT_NAME } from "./hunt-checks";

export type HuntOption = { id: string; name: string };

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/** Puts what a form adds in a hunt, or starts one with it (T305). Optional, so it starts on "None". */
export function HuntPick({ hunts, startedName, onChange }: { hunts: HuntOption[]; /** The hunt this form just started, so the next batch goes in it too. */ startedName?: string; /** So a question about the last one goes away. */ onChange: () => void }) {
  const [picked, setPicked] = useState("");
  // Another new hunt was asked for since.
  const [left, setLeft] = useState<string>();
  const started = picked === "new" && startedName && startedName !== left ? hunts.find((h) => h.name.toLowerCase() === startedName.toLowerCase()) : undefined;
  const value = started?.id ?? picked;
  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Pheno hunt (optional)</span>
        <select
          name="huntId"
          autoComplete="off"
          value={value}
          onChange={(e) => {
            setLeft(startedName);
            setPicked(e.target.value);
            onChange();
          }}
          className={inputClass}
        >
          <option value="">None</option>
          {hunts.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
          <option value="new">Start a new hunt</option>
        </select>
      </label>
      {value === "new" && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Name of the hunt</span>
          <input name="huntName" required maxLength={MAX_HUNT_NAME} placeholder="Winter hunt" className={inputClass} />
        </label>
      )}
    </>
  );
}
