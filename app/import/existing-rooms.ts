import type { RoomType } from "@/db/room-types";
import { gridOf } from "../rooms/zone-labels";
import { type ImportPlan, nameKey, type PlannedRoom, type PlannedTable } from "./import-plan";

// Fits a sheet's rooms to the ones the app already has, e.g. from setting up by hand first (T75).
// Pure, so it's tested without a database.

export type ExistingRoom = {
  id: string;
  name: string;
  type: RoomType;
  isHidden?: boolean;
  tables: { id: string; name: string; isHidden?: boolean; zones: { id: string; label: string }[] }[];
};

/** One room of the sheet: the app's own one if it has it, and which of its tables are new. */
export type RoomMatch = {
  planned: PlannedRoom;
  existing?: ExistingRoom;
  tables: { planned: PlannedTable; existing?: ExistingRoom["tables"][number] }[];
};

/**
 * Finds each room and table of the sheet in the app, by name, ignoring capitals. One that's there is
 * used as it is, so it has to be the same: anything that differs is a problem. Rooms and tables that
 * only the app has are left alone.
 */
export function matchRooms(
  plan: Pick<ImportPlan, "rooms">,
  existing: ExistingRoom[],
): { matches: RoomMatch[]; problems: string[] } {
  const problems: string[] = [];
  const matches = plan.rooms.map((planned): RoomMatch => {
    const room = existing.find((r) => nameKey(r.name) === nameKey(planned.name));
    if (room && room.type !== planned.type) {
      problems.push(
        `${room.name} is a ${room.type} room in the app, but the Rooms tab says ${planned.type}. Change one of them.`,
      );
    }
    if (room?.isHidden) problems.push(`${room.name} is hidden in the app. Bring it back on the Rooms page first.`);
    return {
      planned,
      existing: room,
      tables: planned.tables.map((t) => {
        const table = room?.tables.find((x) => nameKey(x.name) === nameKey(t.name));
        if (!table) return { planned: t };
        if (table.isHidden) {
          problems.push(`${room!.name} · ${table.name} is hidden in the app. Bring it back on the Rooms page first.`);
        }
        const grid = gridOf(table.zones.map((z) => z.label));
        const says = `the Rooms tab says ${t.grid.rows} by ${t.grid.columns}`;
        if (!grid) {
          problems.push(`${room!.name} · ${table.name} in the app isn't a full grid, but ${says}.`);
        } else if (grid.rows !== t.grid.rows || grid.columns !== t.grid.columns) {
          problems.push(
            `${room!.name} · ${table.name} is ${grid.rows} by ${grid.columns} in the app (rows by columns), but ${says}. Change one of them.`,
          );
        }
        return { planned: t, existing: table };
      }),
    };
  });
  return { matches, problems };
}
