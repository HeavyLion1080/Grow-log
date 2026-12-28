import type { RoomOption } from "./batch-form";
import { placesOf } from "./batch-view";
import { byStage } from "./room-groups";
import { byDaysInStage, type GroupBatch } from "./stage-groups";

// Home's views (T182): what's under each stage, by room or by strain, as levels that open one at a
// time. Given what `stageGroups` put in one stage, so the totals match. Worked out, never stored.

/** How Home is laid out, from its link (`?by=` and `&then=`). */
export type HomeView =
  | { by: "stage"; then: "room" | "strain" }
  | { by: "room"; then: "location" | "strain" };

type Param = string | string[] | undefined;

/**
 * Home's view from its link. Anything missing or unknown is By stage, then by room, and By room
 * alone is by location, so links from before T182b still work. `startsByRoom` is the grower's setting for
 * a link that says nothing (T225).
 */
export function readHomeView({ by, then }: { by?: Param; then?: Param }, startsByRoom = false): HomeView {
  if (by === "room" || (startsByRoom && !by && !then)) return { by: "room", then: then === "strain" ? "strain" : "location" };
  return { by: "stage", then: then === "strain" ? "strain" : "room" };
}

/** The link for a view. By stage has to say so if Home starts by room. */
export function homeHref(view: HomeView, startsByRoom = false): string {
  if (view.by === "room") return view.then === "strain" ? "/?by=room&then=strain" : "/?by=room";
  return view.then === "strain" ? "/?then=strain" : startsByRoom ? "/?by=stage" : "/";
}

export type TreeBatch = GroupBatch & {
  id: string;
  plantCount: number;
  zoneId?: string | null;
  strainId: string;
  strainName: string;
  breeder: string;
  phenoId: string;
  phenoNumber: number;
  isKeeper: boolean;
};

/**
 * One level: a room, table, strain or pheno, or batches with no zone yet. A table, a pheno and
 * "No zone yet" hold batches; a room or strain holds the next level. `key` is from IDs, so an
 * opened one stays open when the page reloads on return.
 */
export type HomeNode<T> = {
  key: string;
  kind: "room" | "table" | "noZone" | "strain" | "pheno";
  label: string;
  children: HomeNode<T>[];
  batches: T[];
  batchCount: number;
  plantCount: number;
  /** Phenos only, so the tags show while it's folded. */
  isKeeper?: boolean;
  hasMother?: boolean;
};

function node<T extends TreeBatch>(
  key: string,
  kind: HomeNode<T>["kind"],
  label: string,
  inside: { children?: HomeNode<T>[]; batches?: T[] },
): HomeNode<T> {
  const children = inside.children ?? [];
  const batches = inside.batches ?? [];
  const all = [...batches, ...children.flatMap((c) => allBatches(c))];
  return {
    key,
    kind,
    label,
    children,
    batches,
    batchCount: all.length,
    plantCount: all.reduce((sum, b) => sum + b.plantCount, 0),
  };
}

/** Every batch under a level. */
export function allBatches<T>(n: HomeNode<T>): T[] {
  return [...n.batches, ...n.children.flatMap((c) => allBatches(c))];
}

/**
 * Where a strain's batches are (T202): "in 3 rooms", or with one room its name, "in Flower room".
 * Batches with no zone aren't a room, so with none in a zone there's nothing to say.
 */
export function roomWords(
  batches: { zoneId?: string | null }[],
  rooms: RoomOption[],
): string | undefined {
  const places = placesOf(rooms);
  const found = new Map<string, string>();
  for (const { zoneId } of batches) {
    const room = zoneId ? places.get(zoneId)?.room : undefined;
    if (room) found.set(room.id, room.name);
  }
  if (found.size === 0) return undefined;
  return found.size === 1 ? `in ${[...found.values()][0]}` : `in ${found.size} rooms`;
}

/**
 * One stage's batches by room (T182a): rooms and tables in the Rooms page's order, a table's
 * batches by zone (A2 before A10), then most days in the stage. Then the ones with no zone yet.
 */
export function stageByRoom<T extends TreeBatch>(
  stage: string,
  batches: T[],
  rooms: RoomOption[],
): HomeNode<T>[] {
  const places = placesOf(rooms);
  const placeOf = (b: T) => (b.zoneId ? places.get(b.zoneId) : undefined);
  const placed = batches
    .filter((b) => placeOf(b))
    .sort((a, b) => placeOf(a)!.order.zone - placeOf(b)!.order.zone || byDaysInStage(a, b));

  const roomNodes: { id: string; name: string; tables: { id: string; name: string; batches: T[] }[] }[] =
    [];
  for (const b of placed) {
    const { room, table } = placeOf(b)!;
    let r = roomNodes.at(-1);
    if (r?.id !== room.id) {
      r = { id: room.id, name: room.name, tables: [] };
      roomNodes.push(r);
    }
    let t = r.tables.at(-1);
    if (t?.id !== table.id) {
      t = { id: table.id, name: table.name, batches: [] };
      r.tables.push(t);
    }
    t.batches.push(b);
  }
  const noZone = batches.filter((b) => !placeOf(b));
  return [
    ...roomNodes.map((r) =>
      node<T>(`${stage}:${r.id}`, "room", r.name, {
        children: r.tables.map((t) =>
          node<T>(`${stage}:${t.id}`, "table", t.name, { batches: t.batches }),
        ),
      }),
    ),
    ...(noZone.length > 0
      ? [node<T>(`${stage}:no-zone`, "noZone", "No zone yet", { batches: noZone })]
      : []),
  ];
}

/**
 * Batches by strain, under one stage (T182a) or one room (T182b): strains by name, with the
 * breeder when two share a name, then phenos by number, then stage in grow order and most days in
 * the stage. `prefix` (the stage or room) keeps keys apart between sections.
 */
export function byStrain<T extends TreeBatch>(prefix: string, batches: T[]): HomeNode<T>[] {
  const strains = new Map<string, T[]>();
  for (const b of batches) strains.set(b.strainId, [...(strains.get(b.strainId) ?? []), b]);
  const names = [...strains.values()].map(([b]) => b.strainName.toLowerCase());
  const shared = (name: string) => names.filter((n) => n === name.toLowerCase()).length > 1;

  return [...strains.entries()]
    .map(([strainId, ofStrain]) => {
      const [first] = ofStrain;
      const label = shared(first.strainName)
        ? `${first.strainName} (${first.breeder})`
        : first.strainName;
      const phenos = new Map<string, T[]>();
      for (const b of ofStrain) phenos.set(b.phenoId, [...(phenos.get(b.phenoId) ?? []), b]);
      const children = [...phenos.entries()]
        .sort(([, [a]], [, [b]]) => a.phenoNumber - b.phenoNumber)
        .map(([phenoId, ofPheno]) => ({
          ...node<T>(`${prefix}:${phenoId}`, "pheno", `#${ofPheno[0].phenoNumber}`, {
            batches: ofPheno.toSorted((a, b) => byStage(a, b) || byDaysInStage(a, b)),
          }),
          isKeeper: ofPheno[0].isKeeper,
          hasMother: ofPheno.some((b) => b.isMother),
        }));
      return node<T>(`${prefix}:${strainId}`, "strain", label, { children });
    })
    .sort(
      (a, b) =>
        a.label.localeCompare(b.label, "en", { sensitivity: "base", numeric: true }) ||
        a.key.localeCompare(b.key),
    );
}
