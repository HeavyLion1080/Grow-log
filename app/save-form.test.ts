import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { orNoAnswer } from "./save-form";

const online = (...states: boolean[]) => {
  vi.stubGlobal("navigator", { get onLine() { return states.length > 1 ? states.shift() : states[0]; } });
};
afterEach(() => vi.unstubAllGlobals());
const fail = () => Promise.reject(new TypeError("Failed to fetch"));

describe("a save with no answer (T304)", () => {
  it("passes on what the save says", async () => {
    online(true);
    expect(await orNoAnswer(async () => ({ ok: true }))).toEqual({ ok: true });
  });
  it("only says nothing was saved when it was offline all along", async () => {
    online(false, false);
    expect(await orNoAnswer(fail)).toEqual({ error: expect.stringContaining("nothing was saved") });
    online(false, true);
    expect(await orNoAnswer(fail)).toEqual({ error: expect.stringContaining("may be saved") });
    online(true, false);
    expect(await orNoAnswer(fail)).toEqual({ error: expect.stringContaining("may be saved") });
  });
  it("only says to save again where that can't save twice", async () => {
    online(true);
    expect(await orNoAnswer(fail, true)).toEqual({ error: expect.stringContaining("never saves it twice") });
  });
  it("lets a redirect through", async () => {
    online(true);
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/;307;" });
    await expect(orNoAnswer(() => Promise.reject(redirect))).rejects.toBe(redirect);
  });
});

it("is used by every form, so a lost connection never takes one off the page", () => {
  const files = readdirSync("app", { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".tsx"))
    .map((path) => ({ path: path.replaceAll("\\", "/"), code: readFileSync(`app/${path}`, "utf8") }));
  expect(files.length).toBeGreaterThan(100);
  const others = files.filter((f) => f.path !== "save-form.tsx" && f.code.includes('"use client"'));
  expect(others.filter((f) => f.code.includes("useActionState")).map((f) => f.path)).toEqual([]);
  // One that runs a save itself has to catch it.
  const uncaught = others.filter(
    (f) => /useTransition\(|^import \{(?! type).*actions";/m.test(f.code) && !/catch|orNoAnswer|useSaveAction|useSave\(/.test(f.code),
  );
  // Two load a page again and save nothing, the other only hands its action to RemoveButton, which catches.
  expect(uncaught.map((f) => f.path).toSorted()).toEqual(["error.tsx", "refresh-button.tsx", "rooms/reading-list.tsx"]);
});
