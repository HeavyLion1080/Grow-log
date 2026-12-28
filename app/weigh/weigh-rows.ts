import type { WeighedAs } from "@/db/weighed-as";
import type { Stage } from "../batches/batch-status";
import { daysBetween } from "../batches/day-counter";
import { dayIn } from "../batches/event-time";
import { byLabel } from "../rooms/zone-names";
import { isWeightType, type WeightType } from "../batches/weights";

// Which batches the weighing screen (/weigh) lists, room by room. Pure, so it runs in the browser,
// which knows the device's day.

export type WeighedEvent = {
  id: string;
  occurredAt: Date;
  weightGrams: number | null;
  weighedAs?: WeighedAs | null;
  heightCm?: number | null;
  /** Trimmed weights only: there was more to trim. */
  isMore?: boolean;
};

/** Fresh frozen is a harvest here too (T127). */
type WeighedStep = Exclude<WeightType, "frozen">;
const isWeighedStep = (step: WeighStep): step is WeighedStep => isWeightType(step);

/** What the screen can go through: weights at the harvest and after the dry, trimmed weights (T253) and heights (T249). */
export type WeighStep = WeighedStep | "trimmed" | "height";

/** How long a dried batch waits for its trimmed weight. */
const LISTED_DAYS = 60;

export type WeighBatch = {
  id: string;
  name: string;
  label: string;
  stage?: Stage;
  zoneId?: string;
  /** The batch's own harvests and dry dones that still count, oldest first. */
  harvests: WeighedEvent[];
  dryDones: WeighedEvent[];
  trims?: WeighedEvent[];
  heights?: WeighedEvent[];
  /** In flower from a flip, with no first pistils since it (T334). */
  canShowPistils?: boolean;
  plantCount?: number;
};

export type ZonePlace = { roomId: string; roomName: string; tableName: string; label: string; spot?: string };

export type WeighRow<B extends WeighBatch = WeighBatch> =
  /** `earlier` is what was cut and weighed on another day (T82), e.g. the tops. */
  | { batch: B; status: "to weigh"; earlier?: WeighedEvent }
  /** Logged on the picked day, maybe from another phone. Can be undone. */
  | { batch: B; status: "done"; event: WeighedEvent }
  /** Logged without a weight, on any day, so the weight can still be added. */
  | { batch: B; status: "no weight"; event: WeighedEvent };

export type WeighRoom<B extends WeighBatch = WeighBatch> = {
  id: string;
  name: string;
  rows: WeighRow<B>[];
};

// The stage a batch is weighed in, and the one it's in once weighed.
const STAGES: Record<WeighedStep, { before: Stage; after: Stage }> = {
  harvested: { before: "Flower", after: "Drying" },
  dry_done: { before: "Drying", after: "Dried" },
};

function rowFor<B extends WeighBatch>(
  batch: B,
  step: WeighStep,
  day: string,
  timeZone: string,
  withHarvested: boolean,
): WeighRow<B> | undefined {
  if (!isWeighedStep(step)) {
    const events = (step === "trimmed" ? batch.trims : batch.heights) ?? [];
    const isListed = step === "trimmed"
      ? batch.stage === "Dried"
      : batch.plantCount !== 0 && (batch.stage === "Seedling" || batch.stage === "Veg" || batch.stage === "Flower");
    if (!isListed) return undefined;
    const event = events.findLast((e) => dayIn(timeZone, e.occurredAt) === day);
    if (event) return { batch, status: "done", event };
    // An old one nobody weighed after trimming would stay on the list for good.
    const driedAt = batch.dryDones.at(-1)?.occurredAt;
    if (step === "trimmed" && events.length === 0 && driedAt && daysBetween(dayIn(timeZone, driedAt), day) > LISTED_DAYS) return undefined;
    // Trimmed on another day, and that was all of it.
    if (step === "trimmed" && events.length > 0 && !events.at(-1)!.isMore) return undefined;
    return { batch, status: "to weigh" };
  }
  const { before, after } = STAGES[step];
  if (batch.stage === before) return { batch, status: "to weigh" };
  if (batch.stage !== after && !(step === "harvested" && batch.stage === "Frozen")) return undefined;
  const event = (step === "harvested" ? batch.harvests : batch.dryDones).at(-1);
  if (!event) return undefined;
  if (event.weightGrams === null) return { batch, status: "no weight", event };
  if (dayIn(timeZone, event.occurredAt) === day) return { batch, status: "done", event };
  return withHarvested && step === "harvested" ? { batch, status: "to weigh", earlier: event } : undefined;
}

/** How many batches still miss this step's weight: the rows of its lists that aren't done (T196). */
export function leftToWeigh(batches: WeighBatch[], step: WeighedStep): number {
  // The day only picks which rows are done, and those aren't counted, so none is given.
  return weighRooms(batches, new Map(), [], { step, day: "", timeZone: "UTC" })
    .flatMap((r) => r.rows)
    .filter((r) => r.status !== "done").length;
}

/** The step the screen opens on: Dry done only when it's all there is left to weigh (T196). */
export function openingStep(left: Record<WeighedStep, number>): WeighedStep {
  return left.harvested === 0 && left.dry_done > 0 ? "dry_done" : "harvested";
}

const NO_ZONE = "none";

/**
 * Every room with batches to weigh for this step on `day`, in the order rooms are given, each
 * sorted by table, then zone (A2 before A10), then name. Batches with no zone go last.
 * `batches` are the current ones only (isCurrent).
 */
export function weighRooms<B extends WeighBatch>(
  batches: B[],
  places: Map<string, ZonePlace>,
  roomOrder: string[],
  { step, day, timeZone, withHarvested = false }: { step: WeighStep; day: string; timeZone: string; /** Also plants that were cut on another day, for the rest of them (T82). */ withHarvested?: boolean },
): WeighRoom<B>[] {
  return inRooms(batches.flatMap((batch) => rowFor(batch, step, day, timeZone, withHarvested) ?? []), places, roomOrder);
}

/** The rows by room, in the order rooms are given, each sorted by table, zone and name. Also for a hunt's scoring walk (T307). */
export function inRooms<R extends { batch: Pick<WeighBatch, "name" | "label" | "zoneId"> }>(
  rows: R[],
  places: Map<string, ZonePlace>,
  roomOrder: string[],
): { id: string; name: string; rows: R[] }[] {
  const byRoom = new Map<string, { id: string; name: string; rows: R[] }>();
  for (const row of rows) {
    const place = row.batch.zoneId ? places.get(row.batch.zoneId) : undefined;
    const id = place?.roomId ?? NO_ZONE;
    const room = byRoom.get(id) ?? { id, name: place?.roomName ?? "No zone yet", rows: [] };
    room.rows.push(row);
    byRoom.set(id, room);
  }

  const placeOf = (row: R) =>
    (row.batch.zoneId && places.get(row.batch.zoneId)) || { tableName: "", label: "" };
  for (const room of byRoom.values()) {
    room.rows.sort((a, b) => {
      const pa = placeOf(a);
      const pb = placeOf(b);
      return (
        pa.tableName.localeCompare(pb.tableName, "en", { numeric: true }) ||
        byLabel(pa, pb) ||
        a.batch.name.localeCompare(b.batch.name, "en", { numeric: true }) ||
        a.batch.label.localeCompare(b.batch.label, "en", { numeric: true })
      );
    });
  }
  const order = [...roomOrder, NO_ZONE];
  return [...byRoom.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
