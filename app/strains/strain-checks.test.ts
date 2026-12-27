import { describe, expect, it } from "vitest";
import { checkCutPheno, checkPhenoRows, readNicknames } from "./strain-checks";

const row = (raw: string, isKeeper = false) => ({ raw, isKeeper });

describe("checkPhenoRows", () => {
  it("takes no phenos, since a new seed strain gets them from Pop seeds (T92)", () => {
    expect(checkPhenoRows([])).toEqual({ phenoRows: [] });
    expect(checkPhenoRows([row("")])).toEqual({ phenoRows: [] });
  });

  it("keeps each number and its keeper tick", () => {
    expect(checkPhenoRows([row("33", true), row("7")])).toEqual({
      phenoRows: [
        { number: 33, isKeeper: true },
        { number: 7, isKeeper: false },
      ],
    });
  });

  it("refuses a wrong number, one above #9999, or one listed twice", () => {
    expect(checkPhenoRows([row("1e3")])).toEqual({ error: 'Pheno number "1e3" must be a whole number of 1 or more.' });
    expect(checkPhenoRows([row("0")])).toEqual({ error: 'Pheno number "0" must be a whole number of 1 or more.' });
    expect(checkPhenoRows([row("10000")])).toEqual({ error: "Pheno numbers go up to #9999." });
    expect(checkPhenoRows([row("7"), row("7")])).toEqual({ error: "Pheno #7 is listed twice." });
  });
});

describe("checkCutPheno", () => {
  it("takes one number, with its keeper tick", () => {
    expect(checkCutPheno([row("33", true)])).toEqual({ phenoRows: [{ number: 33, isKeeper: true }] });
  });

  it("leaves out blank rows, which a page from before T204 can send", () => {
    expect(checkCutPheno([row(""), row("33", true)])).toEqual({
      phenoRows: [{ number: 33, isKeeper: true }],
    });
  });

  it("refuses none, several, or a range", () => {
    expect(checkCutPheno([])).toEqual({ error: "Type the cut's pheno number. No number? Use 1." });
    expect(checkCutPheno([row("")])).toEqual({ error: "Type the cut's pheno number. No number? Use 1." });
    expect(checkCutPheno([row("1"), row("7")]).error).toMatch(/starts with one pheno number/);
    expect(checkCutPheno([row("1 to 10")]).error).toBe(
      'Pheno number "1 to 10" must be a whole number of 1 or more.',
    );
  });
});

describe("readNicknames (T165)", () => {
  it("splits by commas, without blanks, doubles or the strain's own name", () => {
    expect(readNicknames(" GG4,  Original   Glue , gg4,, gorilla glue #4", "Gorilla Glue #4")).toEqual(["GG4", "Original Glue"]);
    expect(readNicknames("", "X")).toEqual([]);
  });

  it("refuses one that's too long, or too many", () => {
    expect(readNicknames("x".repeat(51), "X")).toMatch(/longer than 50/);
    expect(readNicknames("a,b,c,d,e,f,g,h,i,j,k", "X")).toBe("A strain can have up to 10 nicknames.");
  });
});
