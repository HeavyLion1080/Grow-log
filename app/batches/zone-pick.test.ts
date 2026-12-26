// Every form picks a zone room by room (T205), so no long list of every zone comes back.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

it("uses the zone picker in every form that sends a zone", () => {
  const files = readdirSync(__dirname, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => ({ name, text: readFileSync(join(__dirname, name), "utf8") }));
  const using = files.filter((f) => f.text.includes("<ZonePick"));
  // Add batch (and existing), Pop seeds, Split, Move (and Move several), Wrong zone.
  expect(using.length).toBeGreaterThanOrEqual(5);
  for (const f of files) {
    expect(/<select[^<]*name="zoneId"/.test(f.text), f.name).toBe(false);
    expect(f.text.includes("<optgroup"), f.name).toBe(false);
  }
});
