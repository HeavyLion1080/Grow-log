import { expect, it } from "vitest";
import { firstOpenStep, plantForms, readSetup, setupLinks } from "./steps";

const none = { rooms: 0, strains: 0, batches: 0 };

it("asks about the garden first, also for a link it doesn't know", () => {
  expect(readSetup({}, none)).toBeUndefined();
  expect(readSetup({ garden: "old" }, none)).toBeUndefined();
  expect(readSetup({ garden: ["new", "existing"] }, none)).toBeUndefined();
});

it("carries on at the first step with nothing in it", () => {
  expect(readSetup({ garden: "new" }, none)).toEqual({ garden: "new", step: "rooms", isMissing: true });
  expect(readSetup({ garden: "new", step: "junk" }, { ...none, rooms: 1 })?.step).toBe("strains");
  expect(firstOpenStep({ rooms: 1, strains: 1, batches: 0 })).toBe("plants");
  expect(firstOpenStep({ rooms: 1, strains: 1, batches: 5 })).toBe("plants");
  // The link decides, so a step can always be opened again.
  expect(readSetup({ garden: "new", step: "rooms" }, { rooms: 1, strains: 1, batches: 1 })).toEqual({
    garden: "new",
    step: "rooms",
    isMissing: false,
  });
});

it("lets every step be skipped, and says Next once there's something in it", () => {
  expect(setupLinks("existing", "rooms", none)).toEqual({
    back: "/setup",
    next: { href: "/setup?garden=existing&step=strains", label: "Skip for now" },
  });
  expect(setupLinks("existing", "plants", { ...none, batches: 2 })).toEqual({
    back: "/setup?garden=existing&step=strains",
    next: { href: "/setup?garden=existing&step=weighing", label: "Next: Weighing" },
  });
  expect(setupLinks("new", "done", none)).toEqual({ back: "/setup?garden=new&step=weighing" });
});

it("knows which forms can add plants yet", () => {
  expect(plantForms({ roomsWithZones: 0, strains: 1, strainsWithPhenos: 1 }).needs).toBe("rooms");
  expect(plantForms({ roomsWithZones: 1, strains: 0, strainsWithPhenos: 0 }).needs).toBe("strains");
  // One seed strain with no phenos: seeds can go in, clones need a number first.
  expect(plantForms({ roomsWithZones: 1, strains: 1, strainsWithPhenos: 0 })).toEqual({
    needs: undefined,
    canPickPheno: false,
  });
});
