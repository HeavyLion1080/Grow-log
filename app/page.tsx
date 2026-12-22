import { requirePageAccess } from "@/app/access/require-access";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { loadBatches } from "./batches/batch-data";
import { ForgetListView } from "./batches/list-link";
import { ReloadOnReturn } from "./reload-on-return";
import { phenoNumbers } from "./batches/seed-pop";
import { AutoflowerAge, RootedTag, StageDay, StageDayRange } from "./batches/stage-day";
import { viewQuery } from "./batches/batch-view";
import { roomGroups } from "./batches/room-groups";
import { loadLatestReadings } from "./rooms/reading-data";
import { LatestReading } from "./rooms/reading-list";
import { homeLines, stageGroups, type GroupName } from "./batches/stage-groups";
import { tagClass } from "./batches/tag-class";
import { byLabel } from "./rooms/zone-names";

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const sectionId = (name: GroupName) => name.toLowerCase().replaceAll(" ", "-");
/** "3 of 8 zones free", or "full" (T176). */
const freeText = (t: { zoneCount: number; freeZones: number }) =>
  t.freeZones === 0 ? "full" : `${t.freeZones} of ${counted(t.zoneCount, "zone", "zones")} free`;

type View = "stage" | "room";

/** Home's view from its link (T46): `?by=room`, and anything else is by stage. Never saved. */
function readView(by: string | string[] | undefined): View {
  return by === "room" ? "room" : "stage";
}

async function Dashboard({ searchParams }: { searchParams: Promise<{ by?: string | string[] }> }) {
  await connection();
  await requirePageAccess();

  const view = readView((await searchParams).by);
  const [{ batches, zoneNames, roomOptions }, latest] = await Promise.all([
    loadBatches(),
    // Only the room view shows readings (T169).
    view === "room" ? loadLatestReadings() : undefined,
  ]);
  const { groups, driedCount } = stageGroups(batches);

  return (
    <div className="flex flex-col gap-8">
      {groups.length > 0 && <ViewSwitch view={view} />}
      {groups.length === 0 ? (
        <p className="text-zinc-500">
          Nothing growing right now.{" "}
          <Link href="/batches" className="underline">
            Add a batch
          </Link>
        </p>
      ) : view === "stage" ? (
        <nav aria-label="Stages" className="flex flex-wrap gap-x-4 gap-y-2">
          {groups.map((g) => (
            <a key={g.name} href={`#${sectionId(g.name)}`} className="underline">
              {g.name} {g.batches.length}
            </a>
          ))}
        </nav>
      ) : null}

      {groups.some((g) => g.name === "Flower" || g.name === "Drying") && (
        <Link href="/weigh" className="self-start underline">
          Weigh harvest or dry weights
        </Link>
      )}

      {view === "room" ? (
        <RoomView
          onHome={groups.flatMap((g) => g.batches)}
          // Off Home, but still in their zones, so those tables aren't free (T169).
          dried={batches.filter((b) => !b.isSplitUndone && !b.splitInto && b.stage === "Dried")}
          rooms={roomOptions}
          readings={latest ?? new Map()}
          zoneNames={zoneNames}
        />
      ) : (
        groups.map((g) => (
          <section key={g.name} id={sectionId(g.name)} className="flex scroll-mt-4 flex-col gap-2">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h2 className="text-lg font-medium">{g.name}</h2>
              <span className="text-sm text-zinc-500">{totals(g.batches.length, g.plantCount)}</span>
            </div>
            <Lines batches={g.batches} zoneNames={zoneNames} />
          </section>
        ))
      )}

      {driedCount > 0 && (
        <p className="text-sm text-zinc-500">
          {counted(driedCount, "dried batch is", "dried batches are")} on the{" "}
          <Link href="/batches" className="underline">
            Batches page
          </Link>
          .
        </p>
      )}
    </div>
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

/** "By stage" and "By room", the one showing not a link (T46). */
function ViewSwitch({ view }: { view: View }) {
  const views = [
    { view: "stage", label: "By stage", href: "/" },
    { view: "room", label: "By room", href: "/?by=room" },
  ] as const;
  return (
    <nav aria-label="View" className="flex gap-4 text-sm">
      {views.map((v) =>
        v.view === view ? (
          <span key={v.view} aria-current="page" className="font-medium">
            {v.label}
          </span>
        ) : (
          <Link key={v.view} href={v.href} className="underline">
            {v.label}
          </Link>
        ),
      )}
    </nav>
  );
}

/**
 * A group's batches, with each seed pop in a stage folded into one line (T48). With `zoneLabels`
 * (Home by room, T175) each row starts with its zone's label, since the room and table are already
 * in the headings above it.
 */
function Lines({
  batches,
  zoneNames,
  zoneLabels,
}: {
  batches: HomeBatch[];
  zoneNames: ZoneNames;
  zoneLabels?: ZoneNames;
}) {
  return (
    <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {homeLines(batches).map((line) =>
        line.kind === "batch" ? (
          <li key={line.batch.id} className="py-2">
            <BatchRow b={line.batch} zoneNames={zoneNames} zoneLabels={zoneLabels} />
          </li>
        ) : (
          // Keyed by the pop and its stage, so a reload on return keeps an opened one open.
          <li key={`pop-${line.key}`} className="py-2">
            <PopLine batches={line.batches} zoneNames={zoneNames} zoneLabels={zoneLabels} />
          </li>
        ),
      )}
    </ul>
  );
}

/**
 * Home by room (T46): the same batches as by stage, room by room, then table by table, for a walk
 * through the grow. Rooms with nothing growing are named at the end.
 */
function RoomView({
  onHome,
  dried,
  rooms,
  readings,
  zoneNames,
}: {
  onHome: HomeBatch[];
  dried: HomeBatch[];
  rooms: RoomOptions;
  readings: Awaited<ReturnType<typeof loadLatestReadings>>;
  zoneNames: ZoneNames;
}) {
  const { rooms: groups, noZone, empty } = roomGroups(onHome, rooms, dried);
  const typeOf = (id: string) => roomTypeLabel(rooms.find((r) => r.id === id));
  const noZonePlants = noZone.reduce((sum, b) => sum + b.plantCount, 0);
  const zoneLabels: ZoneNames = new Map(
    rooms.flatMap((r) => r.tables.flatMap((t) => t.zones.map((z) => [z.id, z.label] as const))),
  );
  return (
    <>
      <nav aria-label="Rooms" className="flex flex-wrap gap-x-4 gap-y-2">
        {groups.map((r) => (
          <a key={r.id} href={`#room-${r.id}`} className="underline">
            {r.name} {r.batchCount}
          </a>
        ))}
        {noZone.length > 0 && (
          <a href="#no-zone" className="underline">
            No zone yet {noZone.length}
          </a>
        )}
      </nav>
      {groups.map((r) => (
        <section key={r.id} id={`room-${r.id}`} className="flex scroll-mt-4 flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="text-lg font-medium">
              {/* The Batches page filtered to this room, grouped by table. */}
              <Link
                href={`/batches${viewQuery({ room: r.id, group: "table", sort: "newest" })}`}
                className="underline"
              >
                {r.name}
              </Link>
            </h2>
            {typeOf(r.id) && <span className={tagClass}>{typeOf(r.id)}</span>}
            <span className="text-sm text-zinc-500">{totals(r.batchCount, r.plantCount)}</span>
          </div>
          <LatestReading readings={readings.get(r.id) ?? []} />
          {r.tables.map((t) => (
            <div key={t.id} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <h3 className="font-medium">{t.name}</h3>
                <span className="text-sm text-zinc-500">
                  {totals(t.batches.length, t.plantCount)} · {freeText(t)}
                </span>
              </div>
              <Lines batches={t.batches} zoneNames={zoneNames} zoneLabels={zoneLabels} />
            </div>
          ))}
          {r.emptyTables.some((t) => !t.hasDried) && (
            <p className="text-sm text-zinc-500">
              Empty:{" "}
              {r.emptyTables
                .filter((t) => !t.hasDried)
                .map((t) => `${t.name} (${counted(t.zoneCount, "zone", "zones")})`)
                .join(", ")}
            </p>
          )}
          {r.emptyTables.some((t) => t.hasDried) && (
            <p className="text-sm text-zinc-500">
              Only dried batches:{" "}
              {r.emptyTables
                .filter((t) => t.hasDried)
                .map((t) => `${t.name} (${freeText(t)})`)
                .join(", ")}
            </p>
          )}
        </section>
      ))}
      {noZone.length > 0 && (
        <section id="no-zone" className="flex scroll-mt-4 flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="text-lg font-medium">No zone yet</h2>
            <span className="text-sm text-zinc-500">{totals(noZone.length, noZonePlants)}</span>
          </div>
          <Lines batches={noZone} zoneNames={zoneNames} />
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
 * zone's label instead of ending with the zone's full name (T175).
 */
function BatchRow({
  b,
  zoneNames,
  zoneLabels,
}: {
  b: HomeBatch;
  zoneNames: ZoneNames;
  zoneLabels?: ZoneNames;
}) {
  const label = zoneLabels && b.zoneId ? zoneLabels.get(b.zoneId) : undefined;
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-2">
        {label && <ZoneTag label={label} />}
        <Link href={`/batches/${b.id}`} className="font-medium underline">
          {b.strainName} #{b.phenoNumber}
        </Link>
        <span className="text-sm text-zinc-500">{b.label}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 text-sm">
        <StageDay stage={b.stage} startedAt={b.stageStartedAt} isEstimated={b.isStageStartEstimated} />
        {b.isRooted && <RootedTag rooted={b.rooted} isMother={b.isMother} />}
        {b.isMother && <span className={tagClass}>Mother</span>}
      </div>
      {b.sown && <AutoflowerAge sownAt={b.sown.occurredAt} isEstimated={b.sown.isEstimated} />}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {counted(b.plantCount, "plant", "plants")}
        {!label && <> · {(b.zoneId && zoneNames.get(b.zoneId)) ?? "No zone yet"}</>}
      </p>
    </>
  );
}

/**
 * A pop's zone labels for Home by room (T175): "A1, A2, A10" as a tag up to 4 of them, else plain
 * "in 5 zones", which isn't a label.
 * Nothing when none of its batches has a zone.
 */
function popLabels(
  batches: HomeBatch[],
  zoneLabels: ZoneNames,
): { tag: string; text?: undefined } | { text: string; tag?: undefined } | undefined {
  const labels = [...new Set(batches.flatMap((b) => (b.zoneId ? [b.zoneId] : [])))]
    .map((id) => ({ label: zoneLabels.get(id) ?? "?" }))
    .sort(byLabel)
    .map((z) => z.label);
  if (labels.length === 0) return undefined;
  return labels.length <= 4 ? { tag: labels.join(", ") } : { text: `in ${labels.length} zones` };
}

/** Where a pop's batches are: one zone, "in 3 zones", and how many have none yet. */
function popPlace(batches: HomeBatch[], zoneNames: ZoneNames): string {
  const zones = [...new Set(batches.flatMap((b) => (b.zoneId ? [b.zoneId] : [])))];
  const noZone = batches.length - batches.filter((b) => b.zoneId).length;
  const place =
    zones.length === 0
      ? "No zone yet"
      : zones.length === 1
        ? (zoneNames.get(zones[0]) ?? "1 zone")
        : `in ${zones.length} zones`;
  return zones.length > 0 && noZone > 0 ? `${place} · ${noZone} with no zone yet` : place;
}

/**
 * A seed pop's batches in one stage, folded into one line that opens to show each (T48). The
 * batch and plant totals above count each batch, as before.
 */
function PopLine({
  batches,
  zoneNames,
  zoneLabels,
}: {
  batches: HomeBatch[];
  zoneNames: ZoneNames;
  zoneLabels?: ZoneNames;
}) {
  // homeLines only folds 2 or more, so there's always a first.
  const [first] = batches;
  const isOneStrain = batches.every((b) => b.strainId === first.strainId);
  const range = phenoNumbers(batches);
  const plants = batches.reduce((sum, b) => sum + b.plantCount, 0);
  const labels = zoneLabels && popLabels(batches, zoneLabels);
  const noZone = batches.filter((b) => !b.zoneId).length;
  return (
    <details>
      <summary className="cursor-pointer">
        {labels?.tag && (
          <>
            <ZoneTag label={labels.tag} />{" "}
          </>
        )}
        <span className="font-medium">{isOneStrain ? first.strainName : "Seed pop"}</span>
        <span className="text-sm text-zinc-500">
          {" "}
          · {range ? `${batches.length} phenos (#${range.first} to #${range.last})` : counted(batches.length, "batch", "batches")}
        </span>
        <span className="block text-sm">
          <StageDayRange
            stage={first.stage}
            starts={batches.map((b) => ({ startedAt: b.stageStartedAt, isEstimated: b.isStageStartEstimated }))}
          />
        </span>
        <span className="block text-sm text-zinc-600 dark:text-zinc-400">
          {counted(plants, "plant", "plants")}
          {labels
            ? [labels.text, noZone > 0 && `${noZone} with no zone yet`]
                .filter(Boolean)
                .map((part) => ` · ${part}`)
                .join("")
            : ` · ${popPlace(batches, zoneNames)}`}
        </span>
      </summary>
      <ul className="mt-2 ml-3 divide-y divide-zinc-200 border-l-2 border-zinc-200 pl-3 dark:divide-zinc-800 dark:border-zinc-800">
        {/* By pheno number, the way a hunt is walked: #1, #2, #3. */}
        {batches.toSorted((a, b) => a.phenoNumber - b.phenoNumber).map((b) => (
          <li key={b.id} className="py-2">
            <BatchRow b={b} zoneNames={zoneNames} zoneLabels={zoneLabels} />
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function Home({ searchParams }: { searchParams: Promise<{ by?: string | string[] }> }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <ForgetListView />
      <ReloadOnReturn />
      <h1 className="text-2xl font-semibold">Grow Log</h1>
      <nav aria-label="Pages" className="flex flex-wrap gap-x-4 gap-y-2">
        <Link href="/batches" className="underline">
          Batches
        </Link>
        <Link href="/rooms" className="underline">
          Rooms
        </Link>
        <Link href="/strains" className="underline">
          Strains
        </Link>
      </nav>
      <Suspense fallback={<p className="text-zinc-500">Loading batches…</p>}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
