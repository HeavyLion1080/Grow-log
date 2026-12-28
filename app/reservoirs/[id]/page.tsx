import { isHarvestRoom } from "../../../db/room-types";
import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { HideButton } from "@/app/rooms/hide-button";
import { AddReading } from "@/app/rooms/reading-form";
import { loadedFrom, readRange } from "@/app/rooms/climate-chart";
import { loadRooms } from "@/app/rooms/room-data";
import { loadRecipes } from "@/app/recipes/recipe-data";
import { tapLinkClass } from "@/app/tap-size";
import { loadBatches } from "@/app/batches/batch-data";
import { loadTablePrograms } from "@/app/programs/load-table-programs";
import { loadPrograms } from "@/app/programs/program-data";
import { TablePrograms } from "@/app/programs/table-programs";
import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FillList, LastFill, LogFill } from "../fill-forms";
import { loadFeeding, loadFills, loadLatestWater, loadReservoirs, loadWater } from "../reservoir-data";
import { LatestWater, ReservoirForm, TablesFed } from "../reservoir-forms";
import { feedingNow, gallonsText } from "../reservoirs";
import { WaterHistory } from "../water-graph";

/** How many fills the page lists. */
const LISTED = 60;

async function ReservoirDetail({ params, searchParams }: PageProps<"/reservoirs/[id]">) {
  const [{ id }, { days }] = await Promise.all([params, searchParams]);
  await connection();
  await requirePageAccess();

  const all = await loadReservoirs();
  // Compared here, so a malformed ID never reaches Postgres.
  const reservoir = all.find((r) => r.id === id.toLowerCase());
  if (!reservoir) notFound();
  const range = readRange(days);
  const [rooms, feeding, readings, latest, fills, recipes] = await Promise.all([
    loadRooms(),
    loadFeeding(),
    loadWater(reservoir.id, loadedFrom(range, new Date())),
    // Also when it's from before the days shown.
    loadLatestWater(),
    loadFills(reservoir.id),
    loadRecipes(),
  ]);
  const now = feedingNow(feeding);
  const { batches, roomOptions } = await loadBatches();
  const [programs, onTables] = await Promise.all([loadPrograms(), loadTablePrograms(batches, roomOptions)]);
  // Nothing is fed in a drying room, unless its type was changed later.
  const tables = rooms
    .filter((r) => !r.isHidden)
    .flatMap((r) =>
      r.tables
        .filter((t) => !t.isHidden && (!isHarvestRoom(r.type) || now.get(t.id)?.reservoirId === reservoir.id))
        .map((t) => ({ id: t.id, name: t.name, room: r.name })),
    );

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{reservoir.name}</h1>
        <p className="text-zinc-500">
          Reservoir{reservoir.capacityGallons !== null && `, ${gallonsText(reservoir.capacityGallons)}`}
          {reservoir.isHidden && ", hidden. Bring it back to use it again."}
        </p>
        {!reservoir.isHidden && <ReservoirForm reservoir={reservoir} />}
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Last fill</h2>
        <p className="text-sm">
          <LastFill fills={fills} recipes={recipes} />
        </p>
        {!reservoir.isHidden && <LogFill reservoirId={reservoir.id} capacity={reservoir.capacityGallons} recipes={recipes} />}
        {!reservoir.isHidden && (
          <TablePrograms
            tableId={reservoir.id}
            tableName={reservoir.name}
            on={onTables.filter((p) => p.isReservoir && p.tableId === reservoir.id)}
            programs={programs.filter((p) => !p.isHidden && p.kind === "feeding")}
            isReservoir
          />
        )}
        <Link href="/recipes" className={`${tapLinkClass} self-start text-sm`}>
          Recipes
        </Link>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">EC, pH and water temp</h2>
        <LatestWater reading={latest.newest.get(reservoir.id)} withEc={latest.withEc.get(reservoir.id)} />
        {!reservoir.isHidden && <AddReading reservoirId={reservoir.id} />}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Tables it feeds</h2>
        <TablesFed
          reservoirId={reservoir.id}
          tables={tables}
          feeding={feeding}
          names={Object.fromEntries(all.map((r) => [r.id, r.name]))}
          canChange={!reservoir.isHidden}
        />
      </section>
      {fills.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Fills</h2>
          <FillList fills={fills.slice(0, LISTED)} recipes={recipes} />
          {fills.length > LISTED && <p className="text-sm text-zinc-500">Only the newest {LISTED} are shown.</p>}
        </section>
      )}
      {latest.newest.has(reservoir.id) && (
        <WaterHistory path={`/reservoirs/${reservoir.id}`} readings={readings} fills={fills} range={range} />
      )}
      <HideButton kind="reservoir" id={reservoir.id} name={reservoir.name} isHidden={reservoir.isHidden} />
    </>
  );
}

export default function ReservoirPage(props: PageProps<"/reservoirs/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/rooms">Back to Rooms</HomeAndBack>
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading reservoir…</p>}>
        <ReservoirDetail {...props} />
      </Suspense>
    </main>
  );
}
