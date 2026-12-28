import { expect, it } from "vitest";
import { toCsv } from "./csv";

const line = (...cells: Parameters<typeof toCsv>[1][number]) => toCsv(["A"], [cells]).split("\r\n").slice(1).join("\r\n").trimEnd();

it("starts with a byte order mark and ends every line", () => {
  expect(toCsv(["A", "B"], [[1, "x"]])).toBe("\uFEFFA,B\r\n1,x\r\n");
});

it("quotes commas, quotes and line breaks", () => {
  expect(line('Say "hi", ok', "two\nlines")).toBe('"Say ""hi"", ok","two\nlines"');
});

it("never lets text run as a formula", () => {
  expect(line("=1+1", "+1", "-1", "@SUM(A1)", " =1")).toBe("'=1+1,'+1,'-1,'@SUM(A1),' =1");
});

it("keeps numbers as numbers, also below zero, and leaves empty ones empty", () => {
  expect(line(-2.5, 0, null, undefined, true, false)).toBe("-2.5,0,,,Yes,");
});
