import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cellDay, columnIndex, readXlsx, unzip, xmlText } from "./xlsx";

/** A zip of the given files, deflated, with sizes only in the central directory and a data
 * descriptor, as some writers do. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, "utf8");
    const raw = Buffer.from(text, "utf8");
    const data = deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x08, 6); // sizes follow in a data descriptor
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(nameBytes.length, 26);
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(data.length, 8);
    descriptor.writeUInt32LE(raw.length, 12);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, data, descriptor);
    central.push(entry, nameBytes);
    offset += 30 + nameBytes.length + data.length + 16;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

function workbook(sheetXml: string, { date1904 = false } = {}): Buffer {
  return zip({
    "xl/workbook.xml": `<workbook xmlns:r="r"><workbookPr${date1904 ? ' date1904="1"' : ""}/><sheets><sheet name="Batches &amp; more" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/sharedStrings.xml": `<sst><si><t>Label</t></si><si><r><t>Big </t></r><r><rPr/><t xml:space="preserve">Kush</t></r><rPh><t>ignored</t></rPh></si><si><t>A &amp; B</t></si></sst>`,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${sheetXml}</sheetData></worksheet>`,
  });
}

describe("unzip", () => {
  it("reads deflated files whose sizes are only in the central directory", () => {
    const files = unzip(zip({ "a.txt": "hello", "b/c.xml": "<x/>" }));
    expect(files.get("a.txt")?.toString()).toBe("hello");
    expect(files.get("b/c.xml")?.toString()).toBe("<x/>");
  });

  it("refuses a file that isn't a zip", () => {
    expect(() => unzip(Buffer.from("not a zip at all, just some text here"))).toThrow(/isn't an .xlsx/);
  });
});

describe("readXlsx", () => {
  it("places cells by their address, so blank cells don't shift columns", () => {
    const { sheets } = readXlsx(
      workbook(
        `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>` +
          `<row r="3"><c r="B3"><v>42</v></c><c r="D3" t="str"><f>A1*2</f><v>8</v></c></row>`,
      ),
    );
    const rows = sheets.get("Batches & more")!;
    expect(rows[0]).toEqual(["Label", null, "Big Kush"]);
    expect(rows[1]).toEqual([]);
    expect(rows[2]).toEqual([null, 42, null, "8"]);
  });

  it("reads inline strings, booleans, entities and errors", () => {
    const { sheets } = readXlsx(
      workbook(
        `<row r="1"><c r="A1" t="inlineStr"><is><t>GMO &lt;3</t></is></c><c r="B1" t="b"><v>1</v></c>` +
          `<c r="C1" t="s"><v>2</v></c><c r="D1" t="e"><v>#N/A</v></c><c r="E1" s="2"/></row>`,
      ),
    );
    expect(sheets.get("Batches & more")![0]).toEqual(["GMO <3", true, "A & B", "#N/A"]);
  });

  it("reads the 1904 date setting", () => {
    expect(readXlsx(workbook("", { date1904: true })).date1904).toBe(true);
    expect(readXlsx(workbook("")).date1904).toBe(false);
  });
});

describe("cellDay", () => {
  it("reads spreadsheet serial numbers", () => {
    expect(cellDay(46315, false)).toBe("2026-10-20");
    expect(cellDay(46315.5, false)).toBe("2026-10-20");
    expect(cellDay(44853, true)).toBe("2026-10-20");
  });

  it("reads dates typed as text", () => {
    expect(cellDay("2026-10-20", false)).toBe("2026-10-20");
    expect(cellDay("10/20/2026", false)).toBe("2026-10-20");
  });

  it("gives nothing for what isn't a date", () => {
    expect(cellDay(null, false)).toBeUndefined();
    expect(cellDay("around Oct 20", false)).toBeUndefined();
    expect(cellDay(true, false)).toBeUndefined();
  });
});

describe("helpers", () => {
  it("turns column letters into indexes", () => {
    expect(columnIndex("A")).toBe(0);
    expect(columnIndex("Z")).toBe(25);
    expect(columnIndex("AA")).toBe(26);
  });

  it("decodes XML text", () => {
    expect(xmlText("a &amp; b &#65;&#x42; _x000D_")).toBe("a & b AB \r");
  });
});

describe("limits and dates", () => {
  it("skips empty cells far out, and says where something typed is", () => {
    const wb = readXlsx(workbook(`<row r="1"><c r="A1"><v>1</v></c></row><row r="1048576"><c r="A1048576" s="2"/></row>`));
    expect(wb.sheets.get("Batches & more")).toEqual([[1]]);
    expect(wb.tooFar!.size).toBe(0);
    const far = readXlsx(workbook(`<row r="1048576"><c r="XFD1048576"><v>1</v></c></row>`));
    expect(far.tooFar!.get("Batches & more")).toBe("XFD1048576");
  });

  it("refuses a small file that unzips to too much", () => {
    expect(() => readXlsx(workbook(" ".repeat(21 * 1024 * 1024)))).toThrow("too large");
  });

  it("refuses days the calendar doesn't have", () => {
    expect(cellDay("2026-02-31", false)).toBeUndefined();
    expect(cellDay("13/45/2026", false)).toBeUndefined();
    expect(cellDay("2/3/2026", false)).toBe("2026-02-03");
    expect(cellDay(1e12, false)).toBeUndefined();
  });
});
