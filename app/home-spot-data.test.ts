import { describe, expect, it } from "vitest";
import { batchIdIn, readSpot, wasOpen } from "./home-spot-data";

const spot = { href: "/?by=room", batchId: "b1", levels: { t1: true, t2: false }, path: ["t1"] };

describe("the spot Home comes back to (T184)", () => {
  it("reads what was saved, and nothing else", () => {
    expect(readSpot(JSON.stringify(spot))).toEqual(spot);
    for (const bad of [null, "", "null", "{", "1", '{"href":"/"}', '{"href":"/","batchId":"b","levels":null,"path":[]}']) {
      expect(readSpot(bad)).toBeUndefined();
    }
  });

  it("only takes a batch's own page", () => {
    expect(batchIdIn("/batches/b1")).toBe("b1");
    for (const other of ["/batches", "/batches/", "/rooms/b1", "/"]) expect(batchIdIn(other)).toBeUndefined();
  });

  it("opens and closes levels as they were, and leaves a new one or another view alone", () => {
    expect([wasOpen(spot, "/?by=room", "t1"), wasOpen(spot, "/?by=room", "t2")]).toEqual([true, false]);
    expect(wasOpen(spot, "/?by=room", "t3")).toBeUndefined();
    expect(wasOpen(spot, "/", "t1")).toBeUndefined();
    expect(wasOpen(spot, "/?by=room", "toString")).toBeUndefined();
  });
});
