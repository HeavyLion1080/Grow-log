import { tableName } from "../rooms/zone-names";
import type { RoomOption } from "./batch-form";

/** The zones of these rooms as options for a select, grouped by table. */
export function ZoneOptions({ rooms }: { rooms: RoomOption[] }) {
  return rooms.flatMap((room) =>
    room.tables.map((table) => (
      <optgroup key={table.id} label={tableName(room.name, table.name)}>
        {table.zones.map((z) => (
          <option key={z.id} value={z.id}>
            {z.label}
          </option>
        ))}
      </optgroup>
    )),
  );
}
