import { isHarvestRoom } from "../db/room-types";
import { requirePageAccess } from "@/app/access/require-access";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { loadBatches } from "./batches/batch-data";
import { ForgetListView } from "./batches/list-link";
import { JumpLinks } from "./jump-links";
import { RefreshButton } from "./refresh-button";
import { ReloadOnReturn } from "./reload-on-return";
import { viewQuery } from "./batches/batch-view";
import { pollenRisks } from "./batches/pollen";
import { roomGroups } from "./batches/room-groups";
import { freeText } from "./batches/zone-use";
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
import { HomeWarnings } from "./home-warnings";
import { RememberHomeView } from "./home-view-memory";
import { db } from "@/db";
import { readTaken } from "./import/save-import";
import { loadLatestReadings, loadTargets } from "./rooms/reading-data";
import { LatestReading } from "./rooms/reading-list";
import { stageGroups, type GroupName } from "./batches/stage-groups";
import { tagClass } from "./batches/tag-class";
import { loadChores } from "./chores/chore-data";
import { loadTablePrograms } from "./programs/load-table-programs";
import { DueLine } from "./today/due-line";
import { isPutAway, isCurrent } from "./batches/batch-status";
import { waitingOf } from "./today/waiting";
import { loadDueRuns } from "./today/load-due";
import { tapLinkClass } from "./tap-size";
import { TestDatabaseProvider } from "./batches/test-database";
import { loadSettings } from "./settings/load-settings";
import { databaseBadge } from "./database-badge";
import { loadTags } from "./notes/tag-data";
import { TagsProvider } from "./notes/tags-provider";
import { BatchList, BatchRow, counted, FreeZones, StageRanges, TableView, totals, type HomeBatch, type ZoneNames } from "./home-rows";

const sectionId = (name: GroupName) => name.toLowerCase().replaceAll(" ", "-");

type HomeParams = { by?: string | string[]; then?: string | string[] };

async function Dashboard({ searchParams }: { searchParams: Promise<HomeParams> }) {
  await connection();
  await requirePageAccess();

  const { homeByRoom } = await loadSettings();
  const view = readHomeView(await searchParams, homeByRoom);
  const [{ batches, zoneNames, roomOptions }, latest, targets, tags] = await Promise.all([
    loadBatches(),
    // Only the room view shows readings (T169).
    view.by === "room" ? loadLatestReadings() : undefined,
    view.by === "room" ? loadTargets() : [],
    // For the note forms by location (T190).
    view.by === "room" ? loadTags() : [],
  ]);
  const [dueRuns, programs, chores] = await Promise.all([loadDueRuns(batches), loadTablePrograms(batches, roomOptions), loadChores()]);
  const { groups, driedCount } = stageGroups(batches);
  // A new grower can bring a whole sheet at once (T75), by the same rule as the Import page.
  const canImport = batches.length === 0 && !(await readTaken(db));
  // A zone's label alone, for rows under their room and table (T175).
  const zoneLabels: ZoneNames = new Map(
    roomOptions.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, z.label] as const))),
  );

  return (
    // So Home from a batch's page opens the same levels again, at that batch (T184).
    <HomeSpot href={homeHref(view, homeByRoom)}>
      {/* So Home from another page comes back to this view (T182a). */}
      <RememberHomeView href={homeHref(view, homeByRoom)} />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 empty:hidden">
        <DueLine
          chores={chores}
          programs={programs.map((p) => ({ ...p, steps: p.steps.map((s) => ({ ...s, recipe: undefined })) }))}
          // Only what the count needs, not each batch's name and place.
          runs={dueRuns.map((run) => ({
            ...run,
            batches: run.batches.map(({ id, stage, isMother, isAutoflower, plantCount, joinedRunAt, flowerTime, history }) => ({
              id, stage, isMother, isAutoflower, plantCount, joinedRunAt, flowerTime, history,
            })),
          }))}
        />
        <HomeWarnings
          waiting={waitingOf(batches)}
          letGoCount={batches.filter((b) => isCurrent(b) && b.isMother && b.isLetGo).length}
          pollen={pollenRisks(batches.filter(isCurrent), roomOptions).map(({ id, name, risks }) => {
            const males = risks.filter((b) => b.sex === "male").length;
            return { id, name, males, herms: risks.length - males };
          })}
        />
      </div>
      {groups.length > 0 && <ViewSwitch view={view} startsByRoom={homeByRoom} />}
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
              dried={batches.filter((b) => !b.isSplitUndone && !b.splitInto && isPutAway(b.stage))}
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
          {counted(driedCount, "dried or frozen batch is", "dried or frozen batches are")} on the{" "}
          <Link href="/batches" className={tapLinkClass}>
            Batches page
          </Link>
          .
        </p>
      )}
    </HomeSpot>
  );
}

type RoomOptions = Awaited<ReturnType<typeof loadBatches>>["roomOptions"];

/**
 * A room's type as a small label, e.g. "flower room" (T169). Left out when the name already says
 * it, like "Flower 1" or "Dry room", so it doesn't read twice.
 */
function roomTypeLabel(room: RoomOptions[number] | undefined): string | undefined {
  if (!room?.type) return undefined;
  // "clon" so "Cloning room" counts too.
  const word = room.type === "drying" ? "dry" : room.type === "clone" ? "clon" : room.type === "freezer" ? "freez" : room.type;
  return room.name.toLowerCase().includes(word) ? undefined : room.type === "freezer" ? "freezer" : `${room.type} room`;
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
function ViewSwitch({ view, startsByRoom }: { view: HomeView; startsByRoom: boolean }) {
  const stageRoom = { by: "stage", then: "room" } as const;
  const roomLocation = { by: "room", then: "location" } as const;
  return (
    <div className="flex flex-col gap-1">
      <Choices
        label="View"
        choices={[
          { label: "By stage", href: homeHref(stageRoom, startsByRoom), isOn: view.by === "stage" },
          { label: "By room", href: homeHref(roomLocation), isOn: view.by === "room" },
        ]}
      />
      {view.by === "stage" && (
        <Choices
          label="Then"
          choices={[
            { label: "Then by room", href: homeHref(stageRoom, startsByRoom), isOn: view.then === "room" },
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
              <span className="text-sm text-zinc-500">
                {totals(r.batchCount, r.plantCount)} · <FreeZones tables={r.tables} isRoom />
              </span>
            </div>
            <LatestReading
              readings={readings.get(r.id) ?? []}
              targets={targets.filter((t) => t.roomId === r.id)}
              isDrying={isHarvestRoom(rooms.find((x) => x.id === r.id)?.type)}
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
                      isOpen={used.length === 1 && t.batches.length > 0}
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
              const zones = r.tables.reduce((n, t) => ({ zoneCount: n.zoneCount + t.zoneCount, freeZones: n.freeZones + t.freeZones }), { zoneCount: 0, freeZones: 0 });
              const what = [type, r.hasDried && "only dried batches", freeText(zones)].filter(Boolean).join(", ");
              return what ? `${r.name} (${what})` : r.name;
            })
            .join(", ")}
          .
        </p>
      )}
    </>
  );
}

export default function Home({ searchParams }: { searchParams: Promise<HomeParams> }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <ForgetListView />
      <ReloadOnReturn />
      <div className="flex flex-wrap items-center gap-x-4">
        <h1 className="text-2xl font-semibold">Grow Log</h1>
        <RefreshButton />
      </div>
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
        <Link href="/hunts" className={tapLinkClass}>
          Pheno hunts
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
