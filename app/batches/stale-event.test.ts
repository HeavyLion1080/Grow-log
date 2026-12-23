import { describe, expect, test } from "vitest";
import { CHANGED_SINCE, missingEventMessage } from "./stale-event";

describe("missingEventMessage (T178)", () => {
  test("a voided event says the form is out of date, another says it isn't there", () => {
    expect(missingEventMessage(true)).toBe(CHANGED_SINCE);
    expect(missingEventMessage(true)).toMatch(/another device/);
    expect(missingEventMessage(false)).toBe("That event isn't on this batch.");
  });
});
