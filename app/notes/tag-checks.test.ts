import { describe, expect, test } from "vitest";
import { READY_TAGS } from "../../db/note-tags";
import { readTagIds, readTagName, sameTags, tagNameError, tagNames, tagsError } from "./tag-checks";

const [pest, disease, deficiency] = READY_TAGS;

test("a tag's name has no spaces around it or double ones", () => {
  expect(readTagName("  White   fly ")).toBe("White fly");
  expect(readTagName(null)).toBe("");
  expect(tagNameError("")).toBeTruthy();
  expect(tagNameError("x".repeat(31))).toBeTruthy();
  expect(tagNameError("x".repeat(30))).toBeUndefined();
});

test("ticked tags are read once each, in the same order", () => {
  const formData = new FormData();
  for (const id of [disease.id, pest.id.toUpperCase(), pest.id]) formData.append("tagId", id);
  expect(readTagIds(formData)).toEqual([pest.id, disease.id]);
});

test("the same tags in another order are the same", () => {
  expect(sameTags(["a", "b"], ["b", "a"])).toBe(true);
  expect(sameTags(undefined, [])).toBe(true);
  expect(sameTags(["a"], ["a", "b"])).toBe(false);
  expect(sameTags(["a", "b"], ["a", "c"])).toBe(false);
});

describe("tagsError", () => {
  const tags = [
    { ...pest, isHidden: false },
    { ...disease, isHidden: true },
  ];
  test("refuses one that doesn't exist or was hidden", () => {
    expect(tagsError([pest.id], tags)).toBeUndefined();
    expect(tagsError([deficiency.id], tags)).toContain("doesn't exist");
    expect(tagsError([disease.id], tags)).toContain('"Disease" was hidden');
  });
  test("a note can keep a hidden one it had", () => {
    expect(tagsError([pest.id, disease.id], tags, [disease.id])).toBeUndefined();
  });
});

test("names are listed by name, leaving out unknown ones", () => {
  const names = new Map([["1", "pest"], ["2", "Feeding"]]);
  expect(tagNames(["1", "2", "3"], names)).toEqual(["Feeding", "pest"]);
});
