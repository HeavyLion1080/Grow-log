import { describe, expect, it } from "vitest";
import { isRoomType, ROOM_TYPE_CHOICES } from "./room-types";

describe("room types", () => {
  it("takes a drying room", () => {
    expect(isRoomType("drying")).toBe(true);
    expect(isRoomType("mother")).toBe(false);
  });

  it("names every type to pick from", () => {
    expect(ROOM_TYPE_CHOICES).toBe("clone, veg, flower, drying, or freezer");
  });
});
