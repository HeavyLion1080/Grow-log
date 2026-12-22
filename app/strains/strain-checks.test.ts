import { describe, expect, it } from "vitest";
import { checkPhenoRows } from "./strain-checks";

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
