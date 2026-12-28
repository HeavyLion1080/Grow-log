import { expect, it } from "vitest";
import { readAnswer } from "./read-answer";

it("reads an answer back with its dates as dates, and text as text", () => {
  const answer = { ok: true, startMovedTo: new Date("2026-12-01T12:00:00Z"), name: "2026-12-01", at: undefined };
  expect(readAnswer(JSON.stringify(answer))).toEqual({ ok: true, startMovedTo: answer.startMovedTo, name: "2026-12-01" });
});
