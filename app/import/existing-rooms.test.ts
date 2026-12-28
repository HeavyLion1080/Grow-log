import { expect, it } from "vitest";
import { zoneLabels } from "../rooms/zone-labels";
import { matchRooms, type ExistingRoom } from "./existing-rooms";

const plan = {
  rooms: [
    { name: "Flower 1", type: "flower" as const, tables: [{ name: "T1", grid: { rows: 2, columns: 2 } }, { name: "T2", grid: { rows: 1, columns: 3 } }] },
    { name: "Veg", type: "veg" as const, tables: [{ name: "Shelf", grid: { rows: 1, columns: 1 } }] },
  ],
};
const room = (over: Partial<ExistingRoom> = {}, grid = { rows: 2, columns: 2 }): ExistingRoom => ({
  id: "r1",
  name: "FLOWER 1",
  type: "flower",
  tables: [{ id: "t1", name: "t1", zones: zoneLabels(grid).flat().map((label) => ({ id: label, label })) }],
  ...over,
});

it("uses the rooms and tables the app has, and leaves others alone", () => {
  const { matches, problems } = matchRooms(plan, [room(), room({ id: "r2", name: "Dry" })]);
  expect(problems).toEqual([]);
  expect(matches.map((m) => [m.existing?.id, m.tables.map((t) => t.existing?.id)])).toEqual([
    ["r1", ["t1", undefined]],
    [undefined, [undefined]],
  ]);
});

it("refuses a room of another type or a table of another size", () => {
  expect(matchRooms(plan, [room({ type: "veg" }, { rows: 1, columns: 4 })]).problems).toEqual([
    "FLOWER 1 is a veg room in the app, but the Rooms tab says flower. Change one of them.",
    "FLOWER 1 · t1 is 1 by 4 in the app (rows by columns), but the Rooms tab says 2 by 2. Change one of them.",
  ]);
});

it("asks to bring back a hidden room or table first (T65)", () => {
  expect(matchRooms(plan, [room({ isHidden: true })]).problems).toEqual(["FLOWER 1 is hidden in the app. Bring it back on the Rooms page first."]);
  const [t1] = room().tables;
  expect(matchRooms(plan, [room({ tables: [{ ...t1, isHidden: true }] })]).problems).toEqual(["FLOWER 1 · t1 is hidden in the app. Bring it back on the Rooms page first."]);
});
