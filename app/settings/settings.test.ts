import { expect, it } from "vitest";
import { readSettings, settingsValues } from "./settings";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

it("reads the settings, with an unticked box as off", () => {
  expect(readSettings(form({ weighedAs: "fan_leaves_off", archivesMales: "on" }))).toEqual({ weighedAs: "fan_leaves_off", archivesMales: true, scanOpensForm: false });
  expect(readSettings(form({ weighedAs: "buds_only" }))).toEqual({ weighedAs: "buds_only", archivesMales: false, scanOpensForm: false });
  expect(readSettings(form({ weighedAs: "wet" })).error).toBe("Pick how you usually weigh.");
});

it("tells changed settings apart", () => {
  const settings = { weighedAs: "whole_plant", archivesMales: true, scanOpensForm: false } as const;
  expect(settingsValues(settings)).toBe(settingsValues({ ...settings }));
  expect(settingsValues(settings)).not.toBe(settingsValues({ ...settings, archivesMales: false }));
});
