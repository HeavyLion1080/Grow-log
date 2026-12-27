import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { MAX_TAG_NAME, READY_TAGS } from "./note-tags";

const migration = readFileSync(join(__dirname, "../drizzle/0030_note_tags.sql"), "utf8");

test("the migration adds exactly the ready-made tags, with the same IDs", () => {
  const added = [...migration.matchAll(/\('([0-9a-f-]{36})', '([^']+)'\)/g)].map(([, id, name]) => ({ id, name }));
  expect(added).toEqual(READY_TAGS);
});

test("the name limit is the same as the table's", () => {
  expect(migration).toContain(`BETWEEN 1 AND ${MAX_TAG_NAME}`);
});
