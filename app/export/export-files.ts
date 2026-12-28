import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { phenoDecisions, phenoDecisionVoids, phenos, readings, reservoirs, rooms, strains } from "@/db/schema";
import { DECISION_NAMES } from "@/db/pheno-decisions";
import { WEIGHED_AS_NAMES } from "@/db/weighed-as";
import { loadBatches } from "../batches/batch-data";
import { EVENT_NAMES } from "../batches/event-names";
import { dayIn } from "../batches/event-time";
import { judgedText } from "../batches/dry";
import { eventTitle, rootId } from "../batches/follow-ups";
import { clockIn } from "../batches/format-day";
import { toInches } from "../batches/growth";
import { picksText } from "../batches/smoke";
import { batchWeights } from "../batches/weights";
import { loadTags } from "../notes/tag-data";
import { cToF } from "../rooms/readings";
import { type Cell, toCsv } from "./csv";

// The files a grower can keep (T321). Server only. Everything is in it as it's shown in the app, and
// what was taken back or removed too, marked.

type At = (moment: Date | null | undefined) => string;
const round = (n: number, digits = 1) => Number(n.toFixed(digits));

async function batchesFile(at: At): Promise<string> {
  const { batches, zoneNames } = await loadBatches();
  const named = new Map(batches.map((b) => [b.id, `${b.strainName} #${b.phenoNumber} ${b.label}`]));
  return toCsv(
    ["Strain", "Breeder", "Pheno", "Label", "Stage", "Stage since", "Plants now", "Plants at the start", "Zone", "Run", "Mother", "Cut from", "Split from", "Pheno is", "Sex", "Wet weight (g)", "Harvests weighed", "Dry weight (g)", "Dry dones weighed", "Dry weight per plant (g)", "Split undone", "Batch ID"],
    batches.map((b): Cell[] => {
      const { wet, dry } = batchWeights(b.history, b.yieldPlants);
      // A part never looks like the whole.
      const weighed = (w: typeof wet) => w && `${w.weighed} of ${w.events}`;
      const perPlant = dry && dry.weighed === dry.events && dry.plants > 0 ? round(dry.grams / dry.plants) : null;
      return [
        b.strainName, b.breeder, b.phenoNumber, b.label,
        b.stage, at(b.stageStartedAt), b.plantCount, b.startingPlantCount,
        b.zoneId && zoneNames.get(b.zoneId), b.runName, b.isMother,
        b.motherBatchId && named.get(b.motherBatchId), b.splitFrom && named.get(b.splitFrom.id),
        b.phenoStatus && DECISION_NAMES[b.phenoStatus], b.sex,
        wet?.weighed ? wet.grams : null, weighed(wet), dry?.weighed ? dry.grams : null, weighed(dry), perPlant,
        b.isSplitUndone, b.id,
      ];
    }),
  );
}

async function eventsFile(at: At): Promise<string> {
  const [{ batches, zoneNames }, tags] = await Promise.all([loadBatches(), loadTags()]);
  const all = batches.flatMap((b) => b.logged);
  // What a follow-up answers, as it is now: it can be on the batch it was split from, or fixed since.
  const replaces = new Map(all.map((e) => [e.id, e.replacesEventId]));
  const replaced = new Set(replaces.values());
  const newest = new Map(all.filter((e) => e.type !== "voided" && !replaced.has(e.id)).map((e) => [rootId(e.id, replaces), e]));
  const rows = batches.flatMap((b) => {
    const voids = new Map(b.logged.flatMap((e) => (e.voidsEventId ? [[e.voidsEventId, e] as const] : [])));
    return b.logged.flatMap((e) => {
      // Said on the event it takes back, and why.
      if (e.type === "voided") return [];
      const row: Cell[] = [
        at(e.occurredAt), e.isEstimated, b.strainName, b.phenoNumber, b.label,
        EVENT_NAMES[e.type], eventTitle(e, e.followsEventId ? newest.get(rootId(e.followsEventId, replaces)) : undefined) ?? (e.taskName && `${e.taskName}${e.taskSkipped ? " (skipped)" : ""}`),
        e.zoneId && zoneNames.get(e.zoneId), e.lossCount, e.score, e.weightGrams,
        e.weighedAs && WEIGHED_AS_NAMES[e.weighedAs], e.trimGrams, e.larfGrams, e.outGrams,
        e.heightCm === null ? null : round(toInches(e.heightCm)),
        judgedText(e), picksText(e.review), e.tagIds?.map((id) => tags.find((t) => t.id === id)?.name).join(", "),
        e.plantCode, e.notes, voids.has(e.id), voids.get(e.id)?.notes, at(e.createdAt), b.id, e.id,
      ];
      return [{ occurredAt: e.occurredAt, createdAt: e.createdAt, row }];
    });
  });
  rows.sort((a, b) => +a.occurredAt - +b.occurredAt || +a.createdAt - +b.createdAt);
  return toCsv(
    ["When", "Date is a guess", "Strain", "Pheno", "Label", "What", "Details", "Moved to", "Plants lost", "Score", "Weight (g)", "Weighed as", "Trim (g)", "Larf (g)", "Hash or rosin (g)", "Height (in)", "Dry judged by", "More on the smoke", "Tags", "Plant", "Notes", "Taken back", "Why it was taken back", "Logged at", "Batch ID", "Event ID"],
    rows.map((r) => r.row),
  );
}

const KINDS = { spot: "Reading", day_low: "Lowest of the day", day_high: "Highest of the day" } as const;

async function readingsFile(at: At): Promise<string> {
  const rows = await db
    .select({ reading: readings, room: rooms.name, reservoir: reservoirs.name })
    .from(readings)
    .leftJoin(rooms, eq(rooms.id, readings.roomId))
    .leftJoin(reservoirs, eq(reservoirs.id, readings.reservoirId))
    .orderBy(asc(readings.takenAt), asc(readings.createdAt));
  const inF = (c: number | null) => (c === null ? null : round(cToF(c)));
  return toCsv(
    ["When", "Room", "Reservoir", "Kind", "Temp (F)", "Humidity (%)", "EC", "pH", "Water temp (F)", "Removed"],
    rows.map(({ reading: r, room, reservoir }) => [
      // A day's low and high have no time of their own.
      r.kind === "spot" ? at(r.takenAt) : r.takenAt.toISOString().slice(0, 10),
      room, reservoir, KINDS[r.kind], inF(r.tempC), r.humidity, r.ec, r.ph, inF(r.waterTempC), r.removedAt !== null,
    ]),
  );
}

async function decisionsFile(at: At): Promise<string> {
  const rows = await db
    .select({ made: phenoDecisions, takenBack: phenoDecisionVoids.createdAt, number: phenos.number, strain: strains.name, breeder: strains.breeder })
    .from(phenoDecisions)
    .leftJoin(phenoDecisionVoids, eq(phenoDecisionVoids.decisionId, phenoDecisions.id))
    .innerJoin(phenos, eq(phenos.id, phenoDecisions.phenoId))
    .innerJoin(strains, eq(strains.id, phenos.strainId))
    .orderBy(asc(phenoDecisions.createdAt));
  return toCsv(
    ["When", "Strain", "Breeder", "Pheno", "Decision", "Why", "Notes", "Taken back"],
    rows.map(({ made, takenBack, number, strain, breeder }) => [at(made.createdAt), strain, breeder, number, DECISION_NAMES[made.decision], made.reason, made.notes, takenBack !== null]),
  );
}

export const EXPORT_FILES: Record<string, (at: At) => Promise<string>> = {
  batches: batchesFile,
  events: eventsFile,
  readings: readingsFile,
  decisions: decisionsFile,
};

/** A moment as a sheet reads it, on the grower's clock: "2026-12-28 18:40". */
export function momentIn(timeZone: string): At {
  return (moment) => (moment ? `${dayIn(timeZone, moment)} ${clockIn(timeZone, moment)}` : "");
}
