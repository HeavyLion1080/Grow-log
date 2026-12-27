"use client";

const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const inputClass = "rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900";

/** A date box that starts on a moment's day, on this device. */
export function DayField({ now }: { now: Date }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      Date
      <input
        key={now.getTime()}
        type="date"
        name="day"
        defaultValue={localDay(now)}
        max={localDay(now)}
        required
        className={`${inputClass} self-start`}
      />
    </label>
  );
}

/** A date and time, both starting at `now`, e.g. of a reading. Read with `pickedMoment`. */
export function MomentFields({ now }: { now: Date }) {
  return (
    <div className="flex flex-wrap gap-3">
      <DayField now={now} />
      <label className="flex flex-col gap-1 text-sm">
        Time
        <input key={now.getTime()} type="time" name="time" defaultValue={localTime(now)} required className={inputClass} />
      </label>
    </div>
  );
}

/** What `MomentFields` say, or undefined if it's no date. Boxes left as they were filled in mean now, also if the form was left open for a while. */
export function pickedMoment(data: FormData, now: Date): Date | undefined {
  const isUntouched = data.get("day") === localDay(now) && data.get("time") === localTime(now);
  const at = isUntouched ? new Date() : new Date(`${data.get("day")}T${data.get("time")}`);
  return Number.isNaN(at.getTime()) ? undefined : at;
}

export function NumberField({ name, label, unit, defaultValue }: { name: string; label: string; unit?: string; defaultValue?: number }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <span className="flex items-center gap-1">
        <input name={name} inputMode="decimal" autoComplete="off" defaultValue={defaultValue} className={`${inputClass} w-24`} />
        {unit}
      </span>
    </label>
  );
}

/** What a reservoir's meter shows (T20). */
export function WaterFields() {
  return (
    <div className="flex flex-wrap gap-3">
      <NumberField name="ec" label="EC" unit="mS/cm" />
      <NumberField name="ph" label="pH" />
      <NumberField name="waterTempF" label="Water temp" unit="°F" />
    </div>
  );
}
