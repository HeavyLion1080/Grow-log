import { expect, it } from "vitest";
import { isPhotoFile, readList, toSave } from "./photo-files.mts";

const page = (files: string, more = "<IsTruncated>false</IsTruncated>") => `<?xml version="1.0"?><ListBucketResult>${more}${files}</ListBucketResult>`;

it("reads a list of files, page by page", () => {
  const two = '<Contents><Key>a.jpg</Key><Size>12</Size><ETag>&quot;x&quot;</ETag></Contents><Contents><Key>b.jpg</Key><Size>3</Size></Contents>';
  expect(readList(page(two))).toEqual({ files: [{ name: "a.jpg", bytes: 12 }, { name: "b.jpg", bytes: 3 }], next: undefined });
  expect(readList(page(two, "<IsTruncated>true</IsTruncated><NextContinuationToken>k&amp;1</NextContinuationToken>")).next).toBe("k&1");
  expect(readList(page("")).files).toEqual([]);
});

it("stops instead of calling half a list complete", () => {
  expect(() => readList("<Error><Code>AccessDenied</Code></Error>")).toThrow("didn't answer");
  expect(() => readList(page("", "<IsTruncated>true</IsTruncated>"))).toThrow("halfway");
  expect(() => readList(page("<Contents><Key>a.jpg</Key></Contents>"))).toThrow("couldn't be read");
});

it("only takes the app's own file names, and saves what's missing or cut off", () => {
  const id = "0b8a2f5e-1111-4222-8333-444455556666";
  expect([`${id}.jpg`, `${id}-small.jpg`, `../${id}.jpg`, "x.jpg"].map(isPhotoFile)).toEqual([true, true, false, false]);
  const stored = [{ name: "a", bytes: 1 }, { name: "b", bytes: 2 }, { name: "c", bytes: 3 }];
  expect(toSave(stored, new Map([["a", 1], ["b", 1]])).map((f) => f.name)).toEqual(["b", "c"]);
});
