"use client";

import { useState } from "react";
import { readFlowerTime, timeText, typedTime, type FlowerTime } from "./flower-time";

/** The box for a flowering time (T47), with what it was read as under it. Can be left empty. */
export function FlowerTimeInput({ isAutoflower, saved }: { isAutoflower: boolean; saved?: FlowerTime }) {
  const start = saved ? typedTime(saved) : "";
  // Only for the line under it. The box keeps its own text, so unsaved typing is noticed.
  const [typed, setTyped] = useState(start);
  const read = readFlowerTime(typed, isAutoflower);
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{isAutoflower ? "Seed to harvest (optional)" : "Flowering time (optional)"}</span>
      <span className="text-sm text-zinc-600 dark:text-zinc-400">
        In days or weeks, for the expected harvest date.{" "}
        {isAutoflower
          ? "The day it's sown is day 1, so if the breeder counts from sprouting, add the days it takes to sprout."
          : "The flip to 12/12 is day 1."}
      </span>
      <input
        name="flowerTime"
        autoComplete="off"
        placeholder={isAutoflower ? "70 to 80 days" : "8 to 9 weeks"}
        defaultValue={start}
        onChange={(e) => setTyped(e.target.value)}
        className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
      />
      {typed.trim() && (
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          {read.error ?? (read.time && `Ready on ${timeText(read.time)}.`)}
        </span>
      )}
    </label>
  );
}
