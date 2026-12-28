"use client";

import { waterValues } from "../../reservoirs/water-chart";
import { ticksFor } from "../../rooms/climate-chart";
import { Plot, TimeGraphs } from "../../rooms/time-graph";
import { dayIn } from "../event-time";
import { formatDayTime } from "../format-day";
import { deviceTimeZone, useToday } from "../use-today";
import { wateringTitle, type WateringInfo } from "../watering";

type Watered = { id: string; occurredAt: Date; watering: WateringInfo };

const MEASURES = [
  { name: "EC", key: "ec", runoff: "runoffEc" },
  { name: "pH", key: "ph", runoff: "runoffPh" },
] as const;

/**
 * EC and pH going in next to the runoff's (T284): runoff that climbs away from the feed is salt building
 * up. Nothing until there's runoff on two days.
 */
export function RunoffGraph({ events }: { events: Watered[] }) {
  // Empty on the server, which doesn't know the device's time zone.
  const today = useToday();
  const shown = events.filter(({ watering: w }) => MEASURES.some((m) => w[m.key] !== null || w[m.runoff] !== null));
  const withRunoff = shown.filter(({ watering: w }) => w.runoffEc !== null || w.runoffPh !== null);
  if (!today || new Set(withRunoff.map((e) => dayIn(deviceTimeZone(), e.occurredAt))).size < 2) return null;
  const times = [...new Set(shown.map((e) => +e.occurredAt))].sort((a, b) => a - b);
  const line = (key: "ec" | "ph" | "runoffEc" | "runoffPh") => {
    const points = shown.flatMap((e) => (e.watering[key] === null ? [] : [{ at: +e.occurredAt, value: e.watering[key]! }]));
    return points.length > 0 ? [points] : [];
  };
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Feed and runoff</h2>
      <p className="flex flex-wrap gap-x-6 text-sm">
        <span>
          <span aria-hidden className="text-[#257de0] dark:text-[#338ced]">●</span> Going in
        </span>
        <span>
          <span aria-hidden className="text-amber-700 dark:text-amber-500">◆</span> Runoff
        </span>
      </p>
      <TimeGraphs
        times={times}
        today={today}
        describe={(at) =>
          shown
            .filter((e) => +e.occurredAt === at)
            .map((e) => (
              <span key={e.id} className="block">
                <span className="font-medium">{formatDayTime(e.occurredAt)}: </span>
                {wateringTitle(e.watering)}
              </span>
            ))
        }
      >
        {(frame) =>
          MEASURES.map(({ name, key, runoff }) => {
            const [into, off] = [line(key), line(runoff)];
            if (off.length === 0) return null;
            const ticks = ticksFor(waterValues([...into, ...off], key));
            return (
              <Plot
                key={key}
                name={name}
                note={key === "ec" ? " · mS/cm" : undefined}
                label={`${name} going in and of the runoff, from ${ticks[0]} to ${ticks.at(-1)}`}
                series={{ lines: into, bars: [] }}
                second={off}
                ticks={ticks}
                frame={frame}
              />
            );
          })
        }
      </TimeGraphs>
    </section>
  );
}
