import { expect, it } from "vitest";
import { readSettings, settingsValues } from "./settings";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

it("reads the settings, with an unticked box as off", () => {
  expect(readSettings(form({ weighedAs: "fan_leaves_off", archivesMales: "on" }))).toEqual({ weighedAs: "fan_leaves_off", archivesMales: true, scanOpensForm: false, homeByRoom: false, asksForPhotos: false, jarLow: 55, jarHigh: 65, scoreWords: {} });
  expect(readSettings(form({ weighedAs: "buds_only" }))).toEqual({ weighedAs: "buds_only", archivesMales: false, scanOpensForm: false, homeByRoom: false, asksForPhotos: false, jarLow: 55, jarHigh: 65, scoreWords: {} });
  expect(readSettings(form({ weighedAs: "wet" })).error).toBe("Pick how you usually weigh.");
});

it("tells changed settings apart", () => {
  const settings = { weighedAs: "whole_plant", archivesMales: true, scanOpensForm: false, homeByRoom: false, asksForPhotos: false, jarLow: 55, jarHigh: 65, scoreWords: {} } as const;
  expect(settingsValues(settings)).toBe(settingsValues({ ...settings }));
  expect(settingsValues(settings)).not.toBe(settingsValues({ ...settings, archivesMales: false }));
});

it("keeps only the words that were changed", () => {
  const read = readSettings(form({ weighedAs: "buds_only", "words-density-10": " like  a stone ", "words-density-1": "airy or foxtailing", "words-frost-5": "" }));
  expect(read).toMatchObject({ scoreWords: { density: { 10: "like a stone" } } });
  expect(readSettings(form({ weighedAs: "buds_only", "words-density-10": "a".repeat(81) })).error).toContain("Density 10");
});
