"use client";

import { useState } from "react";
import { JAR_ACTIONS, MAX_DETAIL, type JarAction } from "@/db/see-and-do";
import { Grams } from "./dry-inputs";
import type { JarFields } from "./jars";

// The boxes for a jar in the cure (T314), in the log form and in "Fix a mistake". Read in jars.ts.

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const hintClass = "text-sm text-zinc-600 dark:text-zinc-400";

function ActionPick({ value, onPick }: { value: JarAction; onPick: (action: JarAction) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">What did you do?</span>
      <select name="jarAction" defaultValue={value} onChange={(e) => onPick(e.target.value as JarAction)} className={`${inputClass} self-start`}>
        {Object.entries(JAR_ACTIONS).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function Humidity({ label, value }: { label: string; value?: number | null }) {
  return (
    <input
      name="jarHumidity"
      type="text"
      inputMode="decimal"
      autoComplete="off"
      placeholder="62"
      aria-label={label}
      defaultValue={value ?? undefined}
      className={`${inputClass} w-20`}
    />
  );
}

/** `names` are the batch's jars. */
export function JarsInput({ names }: { names: string[] }) {
  const [action, setAction] = useState<JarAction>(names.length > 0 ? "opened" : "filled");
  return (
    <>
      {names.length > 0 ? <ActionPick value={action} onPick={setAction} /> : <input type="hidden" name="jarAction" value="filled" />}
      {action === "filled" ? (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Name or number of the jar</span>
            <input name="jarName" required maxLength={MAX_DETAIL} autoComplete="off" placeholder="1" className={inputClass} />
            <span className={hintClass}>A bag or tub counts too. The same name again means you refilled it.</span>
          </label>
          <Grams name="jarWeight" label="Flower in it" />
        </>
      ) : action === "emptied" ? (
        <fieldset className="flex flex-col">
          <legend className="text-sm font-medium">Which jars are empty now?</legend>
          {names.map((name) => (
            <label key={name} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="jarEmptied" value={name} />
              <span className="min-w-0 wrap-anywhere">{name}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-medium">{action === "opened" ? "Which jars, and their humidity (optional)" : "Humidity in each jar"}</legend>
          <p className={hintClass}>Read it before you open the jar, best after 12 hours or more closed. Leave out what you didn&apos;t read.</p>
          <ul>
            {names.map((name) => (
              <li key={name} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
                <input type="hidden" name="jar" value={name} />
                {action === "opened" ? (
                  <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2">
                    <input type="checkbox" name="jarOpened" value={name} defaultChecked />
                    <span className="min-w-0 wrap-anywhere">{name}</span>
                  </label>
                ) : (
                  <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
                )}
                <span className="flex items-center gap-1">
                  <Humidity label={`Humidity in jar ${name}, in percent`} />%
                </span>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
    </>
  );
}

/** Fixes one entry. */
export function JarFixInput({ event }: { event: Partial<JarFields> }) {
  const [action, setAction] = useState<JarAction>(event.aspect ?? "filled");
  return (
    <>
      <ActionPick value={action} onPick={setAction} />
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Which jar?</span>
        <input name="jarName" required={action !== "opened"} maxLength={MAX_DETAIL} autoComplete="off" defaultValue={event.detail ?? undefined} className={inputClass} />
        {action === "opened" && <span className={hintClass}>Leave it empty for every jar.</span>}
      </label>
      {action === "filled" ? (
        <Grams name="jarWeight" label="Flower in it" defaultValue={event.weightGrams} />
      ) : action === "emptied" ? null : (
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">Humidity in it, in percent{action === "opened" && " (optional)"}</span>
          <Humidity label="Humidity in it, in percent" value={event.meterReading} />
        </div>
      )}
    </>
  );
}
