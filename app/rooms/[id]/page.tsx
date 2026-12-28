import { isHarvestRoom } from "../../../db/room-types";
import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { Suspense } from "react";
import { connection } from "next/server";
import { loadBatches } from "../../batches/batch-data";
import { isCurrent } from "../../batches/batch-status";
import { loadChores } from "../../chores/chore-data";
import { RoomChores } from "../../chores/room-chores";
import { ClimateHistory, NowTiles } from "../climate";
import { loadedFrom, readRange } from "../climate-chart";
import { RoomLights } from "../light-form";
import { arrivedIn } from "../lights";
import { loadLatestReadings, loadLights, loadRoomReadings, loadTargets } from "../reading-data";
import { AddReading } from "../reading-form";
import { RoomTargets } from "../target-form";
import { targetPresets } from "../targets";
import { findRoom, RoomHeader, zonesOf } from "./room-header";

async function RoomDetail({ params, searchParams }: PageProps<"/rooms/[id]">) {
  const [{ id }, { days }] = await Promise.all([params, searchParams]);
  await connection();
  await requirePageAccess();

  const room = await findRoom(id);
  const range = readRange(days);
  const [readings, latest, allTargets, lights, chores, { batches, roomOptions }] = await Promise.all([
    loadRoomReadings(room.id, loadedFrom(range, new Date())),
    // Also when it's from before the days shown.
    loadLatestReadings(room.id),
    // Every room's, to start a new target from one (T247).
    loadTargets(),
    loadLights([room.id]),
    loadChores(room.id),
    // For the question after a flip (T16).
    loadBatches(),
  ]);
  const targets = allTargets.filter((t) => t.roomId === room.id);
  const zones = zonesOf(room.id, roomOptions);
  const inRoom = batches.filter((b) => isCurrent(b) && b.zoneId && zones.has(b.zoneId));
  const here = inRoom.map((b) => ({
      stage: b.stage,
      isAutoflower: b.isAutoflower,
      isMother: b.isMother,
      plantCount: b.plantCount,
      stageStartedAt: b.stageStartedAt,
      arrivedAt: arrivedIn(b.history, zones),
    }));
  const newest = latest.get(room.id) ?? [];

  return (
    <>
      <RoomHeader room={room} page="environment" batches={inRoom} rooms={roomOptions} />
      {/* A drying room is dark, so only if something was logged. */}
      {(!isHarvestRoom(room.type) || lights.length > 0) && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Lights</h2>
          <RoomLights roomId={room.id} lights={lights} batches={here} canChange={!room.hiddenAt} />
        </section>
      )}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Temp and humidity</h2>
        <NowTiles readings={newest} targets={targets} />
        {!room.hiddenAt && (
          <>
            <AddReading roomId={room.id} />
            <RoomTargets roomId={room.id} targets={targets} presets={targetPresets(allTargets, new Map(roomOptions.map((r) => [r.id, r.name])))} />
          </>
        )}
      </section>
      {!room.hiddenAt && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Chores</h2>
          <RoomChores roomId={room.id} chores={chores} />
        </section>
      )}
      <ClimateHistory
        roomId={room.id}
        readings={readings}
        targets={targets}
        isDrying={isHarvestRoom(room.type)}
        range={range}
      />
    </>
  );
}

export default function RoomPage(props: PageProps<"/rooms/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/rooms">Back to Rooms</HomeAndBack>
      {/* E.g. a reading added on another phone (T167). */}
      <ReloadOnReturn />
      <Suspense fallback={<p className="text-zinc-500">Loading room…</p>}>
        <RoomDetail {...props} />
      </Suspense>
    </main>
  );
}
