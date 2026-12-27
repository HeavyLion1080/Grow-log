import { requirePageAccess } from "@/app/access/require-access";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { loadBatches } from "./batches/batch-data";
import { ForgetListView } from "./batches/list-link";
import { JumpLinks } from "./jump-links";
import { ReloadOnReturn } from "./reload-on-return";
import { AutoflowerAge, RootedTag, StageDay, StageDayRange } from "./batches/stage-day";
import { HarvestExpected } from "./batches/harvest-expected";
import { toHarvestBatch } from "./batches/harvest-time";
import { viewQuery } from "./batches/batch-view";
import { byStage, roomGroups, type TableGroup } from "./batches/room-groups";
import {
  allBatches,
  homeHref,
  readHomeView,
  stageByRoom,
  byStrain,
  roomWords,
  type HomeNode,
  type HomeView,
} from "./batches/home-tree";
import { HomeSpot } from "./home-spot";
import { RememberHomeView } from "./home-view-memory";
import { db } from "@/db";
import { readTaken } from "./import/save-import";
import { loadLatestReadings, loadTargets } from "./rooms/reading-data";
import { LatestReading } from "./rooms/reading-list";
import { isKeptMother, stageGroups, type GroupName } from "./batches/stage-groups";
import { ProblemTags } from "./batches/problem-tags";
import { SexTags } from "./batches/sex-tags";
import { tagClass } from "./batches/tag-class";
import { freeText } from "./batches/zone-use";
import { DueLine } from "./today/due-line";
import { isCurrent } from "./batches/batch-status";
import { waitingOf } from "./today/waiting";
import { WaitingLine } from "./today/waiting-line";
import { loadDueRuns } from "./today/load-due";
import { tapLinkClass } from "./tap-size";
import { TestDatabaseProvider } from "./batches/test-database";
import { databaseBadge } from "./database-badge";
import { loadTags } from "./notes/tag-data";
import { TagsProvider } from "./notes/tags-provider";
import { HomeNote } from "./home-note";

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const sectionId = (name: GroupName) => name.toLowerCase().replaceAll(" ", "-");

/** Mothers of phenos the grower dropped or unmarked, so they aren't kept by mistake (T73). */
function LetGoMothers({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <p>
      <Link href="/batches?mothers=only&keepers=dropped" className={`${tapLinkClass} text-amber-700 dark:text-amber-500`}>
        {count} {count === 1 ? "mother" : "mothers"} of a pheno you no longer keep
      </Link>
    </p>
  );
}

type HomeParams = { by?: string | string[]; then?: string | string[] };

async function Dashboard({ searchParams }: { searchParams: Promise<HomeParams> }) {
  await connection();
  await requirePageAccess();

  const view = readHomeView(await searchParams);
  const [{ batches, zoneNames, roomOptions }, latest, targets, tags] = await Promise.all([
    loadBatches(),
    // Only the room view shows readings (T169).
    view.by === "room" ? loadLatestReadings() : undefined,
    view.by === "room" ? loadTargets() : [],
    // For the note forms by location (T190).
    view.by === "room" ? loadTags() : [],
  ]);
  const dueRuns = await loadDueRuns(batches);
  const { groups, driedCount } = stageGroups(batches);
  // A new grower can bring a whole sheet at once (T75), by the same rule as the Import page.
  const canImport = batches.length === 0 && !(await readTaken(db));
  // A zone's label alone, for rows under their room and table (T175).
  const zoneLabels: ZoneNames = new Map(
    roomOptions.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, z.label] as const))),
  );

  return (
    // So Home from a batch's page opens the same levels again, at that batch (T184).
    <HomeSpot href={homeHref(view)}>
      {/* So Home from another page comes back to this view (T182a). */}
      <RememberHomeView href={homeHref(view)} />
      <DueLine
        // Only what the count needs, not each batch's name and place.
        runs={dueRuns.map((run) => ({
          ...run,
          batches: run.batches.map(({ id, stage, isMother, isAutoflower, plantCount, joinedRunAt, history }) => ({
            id, stage, isMother, isAutoflower, plantCount, joinedRunAt, history,
          })),
        }))}
      />
      <WaitingLine items={waitingOf(batches)} />
      <LetGoMothers count={batches.filter((b) => isCurrent(b) && b.isMother && b.isLetGo).length} />
      {groups.length > 0 && <ViewSwitch view={view} />}
      {batches.length === 0 ? (
        // First launch (T13d): nothing about it is stored, it's only that there's no batch yet.
        <section aria-label="Set up" className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Welcome</h2>
          <p>Set up your rooms, strains and plants step by step. You can stop and carry on any time.</p>
          <p>
            <Link href="/setup" className={`${tapLinkClass} font-medium`}>
              {canImport && roomOptions.length === 0 ? "Set up your grow" : "Carry on setting up"}
            </Link>
          </p>
          {canImport && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              A lot of plants?{" "}
              <Link href="/import" className={tapLinkClass}>
                Import a sheet
              </Link>
            </p>
          )}
        </section>
      ) : groups.length === 0 ? (
        <p className="text-zinc-500">
          Nothing growing right now.{" "}
          <Link href="/batches" className={tapLinkClass}>
            Add a batch
          </Link>
        </p>
      ) : view.by === "stage" ? (
        <nav aria-label="Stages" className="flex flex-wrap gap-x-4">
          {groups.map((g) => (
            <a key={g.name} href={`#${sectionId(g.name)}`} className={tapLinkClass}>
              {g.name} {g.batches.length}
            </a>
          ))}
        </nav>
      ) : null}

      {view.by === "room" ? (
        <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
          <TagsProvider value={tags}>
            <RoomView
              onHome={groups.flatMap((g) => g.batches)}
              // Off Home, but still in their zones, so those tables aren't free (T169).
              dried={batches.filter((b) => !b.isSplitUndone && !b.splitInto && b.stage === "Dried")}
              rooms={roomOptions}
              readings={latest ?? new Map()}
              targets={targets}
              zoneNames={zoneNames}
              zoneLabels={zoneLabels}
              then={view.then}
            />
          </TagsProvider>
        </TestDatabaseProvider>
      ) : (
        groups.map((g) => (
          <section key={g.name} id={sectionId(g.name)} className="flex scroll-mt-4 flex-col gap-2">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h2 className="text-lg font-medium">{g.name}</h2>
              <span className="text-sm text-zinc-500">{totals(g.batches.length, g.plantCount)}</span>
              {/* For a harvest walk (T202), since Home keeps its own order. */}
              {g.name === "Flower" && (
                <Link
                  href={`/batches${viewQuery({ stage: "Flower", sort: "days" })}`}
                  className={`${tapLinkClass} text-sm`}
                >
                  Most days first
                </Link>
              )}
            </div>
            <Nodes
              nodes={
                view.then === "strain"
                  ? byStrain(g.name, g.batches)
                  : stageByRoom(g.name, g.batches, roomOptions)
              }
              zoneNames={zoneNames}
              zoneLabels={zoneLabels}
              // A strain's line says where it is (T202).
              strainRooms={view.then === "strain" ? roomOptions : undefined}
            />
          </section>
        ))
      )}

      {driedCount > 0 && (
        <p className="text-sm text-zinc-500">
          {counted(driedCount, "dried batch is", "dried batches are")} on the{" "}
          <Link href="/batches" className={tapLinkClass}>
            Batches page
          </Link>
          .
        </p>
      )}
    </HomeSpot>
  );
}

type HomeBatch = Awaited<ReturnType<typeof loadBatches>>["batches"][number];
type ZoneNames = Map<string, string>;
type RoomOptions = Awaited<ReturnType<typeof loadBatches>>["roomOptions"];

const totals = (batches: number, plants: number) =>
  `${counted(batches, "batch", "batches")} · ${counted(plants, "plant", "plants")}`;

/**
 * A room's type as a small label, e.g. "flower room" (T169). Left out when the name already says
 * it, like "Flower 1" or "Dry room", so it doesn't read twice.
 */
function roomTypeLabel(room: RoomOptions[number] | undefined): string | undefined {
  if (!room?.type) return undefined;
  // "clon" so "Cloning room" counts too.
  const word = room.type === "drying" ? "dry" : room.type === "clone" ? "clon" : room.type;
  return room.name.toLowerCase().includes(word) ? undefined : `${room.type} room`;
}

/** A row of choices, the one showing not a link. */
function Choices({ label, choices }: { label: string; choices: { label: string; href: string; isOn: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-6 text-sm">
      {choices.map((c) =>
        c.isOn ? (
          <span key={c.href} aria-current="page" className="inline-flex min-h-11 items-center font-medium">
            {c.label}
          </span>
        ) : (
          <Link key={c.href} href={c.href} className={tapLinkClass}>
            {c.label}
          </Link>
        ),
      )}
    </nav>
  );
}

/**
 * How Home is laid out (T182): By stage or By room, then under By stage, by room or by strain, and
 * under By room, by location or by strain.
 */
function ViewSwitch({ view }: { view: HomeView }) {
  const stageRoom = { by: "stage", then: "room" } as const;
  const roomLocation = { by: "room", then: "location" } as const;
  return (
    <div className="flex flex-col gap-1">
      <Choices
        label="View"
        choices={[
          { label: "By stage", href: homeHref(stageRoom), isOn: view.by === "stage" },
          { label: "By room", href: homeHref(roomLocation), isOn: view.by === "room" },
        ]}
      />
      {view.by === "stage" && (
        <Choices
          label="Then"
          choices={[
            { label: "Then by room", href: homeHref(stageRoom), isOn: view.then === "room" },
            {
              label: "by strain",
              href: homeHref({ by: "stage", then: "strain" }),
              isOn: view.then === "strain",
            },
          ]}
        />
      )}
      {view.by === "room" && (
        <Choices
          label="Then"
          choices={[
            { label: "Then by location", href: homeHref(roomLocation), isOn: view.then === "location" },
            {
              label: "by strain",
              href: homeHref({ by: "room", then: "strain" }),
              isOn: view.then === "strain",
            },
          ]}
        />
      )}
    </div>
  );
}

/**
 * Levels under a stage (T182a) or a room (T182b), each tapped open. One with nothing beside it
 * starts open, so a single room or table costs no tap. If a reload on return adds a second one, it
 * closes again. `inRoom`: the room is the heading above, so rows start with their zone's label.
 * With `strainRooms`, a strain's line says which rooms it's in (T202).
 */
function Nodes({
  nodes,
  zoneNames,
  zoneLabels,
  inRoom,
  strainRooms,
}: {
  nodes: HomeNode<HomeBatch>[];
  zoneNames: ZoneNames;
  zoneLabels: ZoneNames;
  inRoom?: boolean;
  strainRooms?: RoomOptions;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {nodes.map((n) => (
        <li key={n.key}>
          <NodeView
            n={n}
            isOnly={nodes.length === 1}
            zoneNames={zoneNames}
            zoneLabels={zoneLabels}
            inRoom={inRoom}
            strainRooms={strainRooms}
          />
        </li>
      ))}
    </ul>
  );
}

/** One level: its summary, then what's under it. A pheno with one batch is just that batch. */
function NodeView({
  n,
  isOnly,
  zoneNames,
  zoneLabels,
  inRoom,
  strainRooms,
}: {
  n: HomeNode<HomeBatch>;
  isOnly: boolean;
  zoneNames: ZoneNames;
  zoneLabels: ZoneNames;
  inRoom?: boolean;
  strainRooms?: RoomOptions;
}) {
  // Under a room and table, a row starts with its zone's label; elsewhere it ends with its zone.
  const labels = n.kind === "table" || inRoom ? zoneLabels : undefined;
  if (n.kind === "pheno" && n.batches.length === 1) {
    return <BatchRow b={n.batches[0]} zoneNames={zoneNames} zoneLabels={labels} />;
  }
  const batches = allBatches(n);
  const where = n.kind === "strain" && strainRooms ? roomWords(batches, strainRooms) : undefined;
  return (
    <details open={isOnly} data-level={n.key}>
      {/* Tall enough to tap with one hand, like the nav links. */}
      <summary className="min-h-11 cursor-pointer">
        <span className="font-medium">{n.label}</span>
        {n.isKeeper && <span className={`${tagClass} ml-2`}>Keeper</span>}
        {n.hasMother && <span className={`${tagClass} ml-2`}>Mother</span>}
        <span className="block text-sm text-zinc-600 dark:text-zinc-400">
          {totals(n.batchCount, n.plantCount)}
          {where && ` · ${where}`}
        </span>
        <StageRanges batches={batches} />
      </summary>
      <div className="mt-2 ml-3 border-l-2 border-zinc-200 pl-3 dark:border-zinc-800">
        {n.children.length > 0 ? (
          <Nodes
            nodes={n.children}
            zoneNames={zoneNames}
            zoneLabels={zoneLabels}
            inRoom={inRoom}
            strainRooms={strainRooms}
          />
        ) : (
          <BatchList
            batches={n.batches}
            zoneNames={zoneNames}
            zoneLabels={labels}
            // Under "No zone yet" already.
            hidePlace={n.kind === "noZone"}
          />
        )}
      </div>
    </details>
  );
}

/**
 * A level's stage days (T182b): one range per stage in grow order, since a room or table can hold
 * several, e.g. "Veg day 3 to 10 · Flower day 20". Under a stage it's just that stage's range.
 */
function StageRanges({ batches }: { batches: HomeBatch[] }) {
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
function BatchList({
  batches,
  zoneNames,
  zoneLabels,
  hidePlace,
  canNote,
}: {
  batches: HomeBatch[];
  zoneNames: ZoneNames;
  zoneLabels?: ZoneNames;
  hidePlace?: boolean;
  canNote?: boolean;
}) {
  return (
    <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {batches.map((b) => (
        <li key={b.id} className="py-2">
          <BatchRow b={b} zoneNames={zoneNames} zoneLabels={zoneLabels} hidePlace={hidePlace} />
          {/* By room, then by location only (T190). */}
          {canNote && <HomeNote batchId={b.id} />}
        </li>
      ))}
    </ul>
  );
}

/**
 * Home by room (T46, T182b): the same batches as by stage, room by room, for a walk through the
 * grow. By location, each room lists every table, and a table every zone in order; by strain, a
 * room's strains, phenos and batches. Rooms with nothing growing are named at the end.
 */
function RoomView({
  onHome,
  dried,
  rooms,
  readings,
  targets,
  zoneNames,
  zoneLabels,
  then,
}: {
  onHome: HomeBatch[];
  dried: HomeBatch[];
  rooms: RoomOptions;
  readings: Awaited<ReturnType<typeof loadLatestReadings>>;
  targets: Awaited<ReturnType<typeof loadTargets>>;
  zoneNames: ZoneNames;
  zoneLabels: ZoneNames;
  then: "location" | "strain";
}) {
  const { rooms: groups, noZone, empty } = roomGroups(onHome, rooms, dried);
  const typeOf = (id: string) => roomTypeLabel(rooms.find((r) => r.id === id));
  const noZonePlants = noZone.reduce((sum, b) => sum + b.plantCount, 0);
  const jumps = groups.length + (noZone.length > 0 ? 1 : 0);
  return (
    <>
      {jumps > 1 && (
        <JumpLinks label={`Jump to a room (${jumps})`}>
          {groups.map((r) => (
            <a key={r.id} href={`#room-${r.id}`} className={tapLinkClass}>
              {r.name} {r.batchCount}
            </a>
          ))}
          {noZone.length > 0 && (
            <a href="#no-zone" className={tapLinkClass}>
              No zone yet {noZone.length}
            </a>
          )}
        </JumpLinks>
      )}
      {groups.map((r) => {
        const used = r.tables.filter((t) => t.batches.length > 0);
        return (
          <section key={r.id} id={`room-${r.id}`} className="flex scroll-mt-4 flex-col gap-3">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h2 className="text-lg font-medium">
                {/* The Batches page filtered to this room, grouped by table. */}
                <Link
                  href={`/batches${viewQuery({ room: r.id, group: "table", sort: "newest" })}`}
                  className={tapLinkClass}
                >
                  {r.name}
                </Link>
              </h2>
              {typeOf(r.id) && <span className={tagClass}>{typeOf(r.id)}</span>}
              <span className="text-sm text-zinc-500">{totals(r.batchCount, r.plantCount)}</span>
            </div>
            <LatestReading
              readings={readings.get(r.id) ?? []}
              targets={targets.filter((t) => t.roomId === r.id)}
              isDrying={rooms.find((x) => x.id === r.id)?.type === "drying"}
            />
            {then === "strain" ? (
              <Nodes
                nodes={byStrain(r.id, used.flatMap((t) => t.batches))}
                zoneNames={zoneNames}
                zoneLabels={zoneLabels}
                inRoom
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {r.tables.map((t) => (
                  <li key={`location:${t.id}`}>
                    <TableView
                      t={t}
                      // Open when it's the only table with something on it (T182).
                      isOnly={used.length === 1 && t.batches.length > 0}
                      zoneNames={zoneNames}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {noZone.length > 0 && (
        <section id="no-zone" className="flex scroll-mt-4 flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="text-lg font-medium">No zone yet</h2>
            <span className="text-sm text-zinc-500">{totals(noZone.length, noZonePlants)}</span>
          </div>
          <BatchList batches={noZone} zoneNames={zoneNames} hidePlace canNote={then === "location"} />
        </section>
      )}
      {empty.length > 0 && (
        <p className="text-sm text-zinc-500">
          Nothing growing or drying in{" "}
          {empty
            .map((r) => {
              const type = typeOf(r.id);
              const what = [type, r.hasDried && "only dried batches"].filter(Boolean).join(", ");
              return what ? `${r.name} (${what})` : r.name;
            })
            .join(", ")}
          .
        </p>
      )}
    </>
  );
}

/**
 * A table in Home by room, then by location (T182b): tapped open to every zone in order, each
 * with its batches under its label. Runs of empty zones in a row are one line. A table with
 * nothing on Home is one dimmed line.
 */
function TableView({
  t,
  isOnly,
  zoneNames,
}: {
  t: TableGroup<HomeBatch>;
  isOnly: boolean;
  zoneNames: ZoneNames;
}) {
  if (t.batches.length === 0) {
    return (
      <p data-level={`location:${t.id}`} className="text-sm text-zinc-500">
        {t.name} ·{" "}
        {t.hasDried
          ? `only dried batches · ${freeText(t)}`
          : `empty · ${counted(t.zoneCount, "zone", "zones")}`}
      </p>
    );
  }
  return (
    <details open={isOnly} data-level={`location:${t.id}`}>
      <summary className="min-h-11 cursor-pointer">
        <span className="font-medium">{t.name}</span>
        <span className="block text-sm text-zinc-600 dark:text-zinc-400">
          {totals(t.batches.length, t.plantCount)} · {freeText(t)}
        </span>
        <StageRanges batches={t.batches} />
      </summary>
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
              <BatchList batches={z.batches} zoneNames={zoneNames} hidePlace canNote />
            </li>
          ),
        )}
      </ul>
    </details>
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
function BatchRow({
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
        <SexTags sex={b.sex} herm={b.herm} />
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

export default function Home({ searchParams }: { searchParams: Promise<HomeParams> }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <ForgetListView />
      <ReloadOnReturn />
      <h1 className="text-2xl font-semibold">Grow Log</h1>
      <nav aria-label="Pages" className="flex flex-wrap gap-x-4">
        <Link href="/today" className={tapLinkClass}>
          Today
        </Link>
        <Link href="/batches" className={tapLinkClass}>
          Batches
        </Link>
        <Link href="/rooms" className={tapLinkClass}>
          Rooms
        </Link>
        <Link href="/strains" className={tapLinkClass}>
          Strains
        </Link>
        <Link href="/runs" className={tapLinkClass}>
          Runs
        </Link>
        <Link href="/weigh" className={tapLinkClass}>
          Weights
        </Link>
        <Link href="/notes" className={tapLinkClass}>
          Notes
        </Link>
        <Link href="/settings" className={tapLinkClass}>
          Settings
        </Link>
      </nav>
      <Suspense fallback={<p className="text-zinc-500">Loading batches…</p>}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
