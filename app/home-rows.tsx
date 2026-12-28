import type { ReactNode } from "react";
import Link from "next/link";
import type { loadBatches } from "./batches/batch-data";
import { HarvestExpected } from "./batches/harvest-expected";
import { FreeSoon } from "./batches/free-soon";
import { toHarvestBatch, type HarvestBatch } from "./batches/harvest-time";
import { ProblemTags } from "./batches/problem-tags";
import { byStage, type TableGroup } from "./batches/room-groups";
import { SexTags } from "./batches/sex-tags";
import { AutoflowerAge, RootedTag, StageDay, StageDayRange } from "./batches/stage-day";
import { isKeptMother } from "./batches/stage-groups";
import { tagClass } from "./batches/tag-class";
import { LastWatered } from "./batches/water-buttons";
import { canWater } from "./batches/watering";
import { freeText } from "./batches/zone-use";
import { HomeNote } from "./home-note";
import { tapLinkClass } from "./tap-size";

// How Home draws tables and batches, also on a room's Plants page (T188). Note forms are in it, so a
// page that uses it needs TagsProvider and TestDatabaseProvider.

export type HomeBatch = Awaited<ReturnType<typeof loadBatches>>["batches"][number];
export type ZoneNames = Map<string, string>;

export const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const totals = (batches: number, plants: number) =>
  `${counted(batches, "batch", "batches")} · ${counted(plants, "plant", "plants")}`;

/**
 * A level's stage days (T182b): one range per stage in grow order, since a room or table can hold
 * several, e.g. "Veg day 3 to 10 · Flower day 20". Under a stage it's just that stage's range.
 */
export function StageRanges({ batches }: { batches: HomeBatch[] }) {
  const stages = [...new Set(batches.toSorted(byStage).map((b) => b.stage))];
  return (
    <span className="block text-sm">
      {stages.map((stage, i) => (
        <span key={stage ?? "none"}>
          {i > 0 && " · "}
          <StageDayRange
            stage={stage}
            starts={batches
              .filter((b) => b.stage === stage)
              .map((b) => ({
                startedAt: b.stageStartedAt,
                isEstimated: b.isStageStartEstimated,
                isKeptMother: isKeptMother(b),
              }))}
          />
        </span>
      ))}
    </span>
  );
}

/** Batch rows in a list, e.g. under a zone or "No zone yet". */
export function BatchList({
  batches,
  zoneNames,
  zoneLabels,
  hidePlace,
  canNote,
  showWatered,
}: {
  batches: HomeBatch[];
  zoneNames: ZoneNames;
  zoneLabels?: ZoneNames;
  hidePlace?: boolean;
  canNote?: boolean;
  showWatered?: boolean;
}) {
  return (
    <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {batches.map((b) => (
        <li key={b.id} className="py-2">
          <BatchRow b={b} zoneNames={zoneNames} zoneLabels={zoneLabels} hidePlace={hidePlace} />
          {showWatered && canWater(b) && <LastWatered watered={b.lastWatered} />}
          {/* By room, then by location only (T190). */}
          {canNote && <HomeNote batchId={b.id} />}
        </li>
      ))}
    </ul>
  );
}

/**
 * A table in Home by room, then by location (T182b), and on a room's Plants page (T188): tapped open to every zone in order, each
 * with its batches under its label. Runs of empty zones in a row are one line. A table with
 * nothing on Home is one dimmed line.
 */
export function TableView({
  t,
  isOpen,
  zoneNames,
  fedBy,
  showWatered,
}: {
  t: TableGroup<HomeBatch>;
  isOpen: boolean;
  zoneNames: ZoneNames;
  /** Its reservoir and last fill (T23), under its name. */
  fedBy?: ReactNode;
  /** Says when each batch was last watered by hand (T117), only on a room's Plants page: Home is full enough. */
  showWatered?: boolean;
}) {
  if (t.batches.length === 0) {
    return (
      <>
      <p data-level={`location:${t.id}`} className="text-sm text-zinc-500">
        {t.name} ·{" "}
        {t.hasDried
          ? `only dried batches · ${freeText(t)}`
          : `empty · ${counted(t.zoneCount, "zone", "zones")}`}
      </p>
      {fedBy}
      </>
    );
  }
  return (
    <details open={isOpen} data-level={`location:${t.id}`}>
      <summary className="min-h-11 cursor-pointer">
        <span className="font-medium">{t.name}</span>
        <span className="block text-sm text-zinc-600 dark:text-zinc-400">
          {totals(t.batches.length, t.plantCount)} · <FreeZones tables={[t]} />
        </span>
        <StageRanges batches={t.batches} />
      </summary>
      {fedBy}
      <ul className="mt-2 ml-3 flex flex-col gap-2 border-l-2 border-zinc-200 pl-3 dark:border-zinc-800">
        {t.zones.map((z) =>
          z.kind === "empty" ? (
            <li key={`${z.firstLabel}-${z.lastLabel}`} className="text-sm text-zinc-500">
              <ZoneTag label={`${z.firstLabel} to ${z.lastLabel}`} /> · {z.count} empty
            </li>
          ) : z.batches.length === 0 ? (
            <li key={z.id} className="text-sm text-zinc-500">
              <ZoneTag label={z.label} /> · {z.hasDried ? "dried batch" : "empty"}
            </li>
          ) : (
            <li key={z.id}>
              <div className="flex items-baseline gap-2">
                <ZoneTag label={z.label} />
                {z.hasDried && <span className="text-sm text-zinc-500">also holds a dried batch</span>}
              </div>
              <BatchList batches={z.batches} zoneNames={zoneNames} hidePlace canNote showWatered={showWatered} />
            </li>
          ),
        )}
      </ul>
    </details>
  );
}

/** "3 of 8 zones free, 2 more after harvests by Jan 10, 2027", of a table or a whole room (T177). */
export function FreeZones({ tables, isRoom }: { tables: TableGroup<HarvestBatch>[]; isRoom?: boolean }) {
  const sum = (of: (t: TableGroup<HarvestBatch>) => number) => tables.reduce((n, t) => n + of(t), 0);
  return (
    <>
      {freeText({ zoneCount: sum((t) => t.zoneCount), freeZones: sum((t) => t.freeZones) })}
      <FreeSoon zones={tables.flatMap((t) => t.used.map((z) => z.map(toHarvestBatch)))} isRoom={isRoom} isFull={tables.every((t) => t.freeZones === 0)} />
    </>
  );
}

/** A zone's label as the tag that starts a row in Home by room (T175), e.g. "A3". */
function ZoneTag({ label }: { label: string }) {
  return (
    <span className="inline-block min-w-10 rounded bg-zinc-100 px-1.5 text-center text-sm font-medium whitespace-nowrap dark:bg-zinc-800">
      {label}
    </span>
  );
}

/**
 * One batch on Home: its name, stage day and where it is. With `zoneLabels` it starts with its
 * zone's label instead of ending with the zone's full name (T175). With `hidePlace` it shows
 * neither, since it's under its zone's label already (T182b).
 */
export function BatchRow({
  b,
  zoneNames,
  zoneLabels,
  hidePlace,
}: {
  b: HomeBatch;
  zoneNames: ZoneNames;
  zoneLabels?: ZoneNames;
  hidePlace?: boolean;
}) {
  const label = zoneLabels && b.zoneId ? zoneLabels.get(b.zoneId) : undefined;
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-2">
        {label && <ZoneTag label={label} />}
        <Link href={`/batches/${b.id}`} className={`${tapLinkClass} font-medium`}>
          {b.strainName} #{b.phenoNumber}
        </Link>
        <span className="text-sm text-zinc-500">{b.label}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 text-sm">
        <StageDay stage={b.stage} startedAt={b.stageStartedAt} isEstimated={b.isStageStartEstimated} />
        {b.isRooted && <RootedTag rooted={b.rooted} isMother={b.isMother} />}
        {b.isMother && <span className={tagClass}>Mother</span>}
        {b.isKeeper && <span className={tagClass}>Keeper</span>}
        <SexTags sex={b.sex} herm={b.herm === "dealt with" ? undefined : b.herm} />
        <ProblemTags items={b.openItems} stage={b.stage} />
      </div>
      {b.sown && <AutoflowerAge sownAt={b.sown.occurredAt} isEstimated={b.sown.isEstimated} />}
      <HarvestExpected batch={toHarvestBatch(b)} />
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {counted(b.plantCount, "plant", "plants")}
        {!label && !hidePlace && <> · {(b.zoneId && zoneNames.get(b.zoneId)) ?? "No zone yet"}</>}
      </p>
    </>
  );
}
