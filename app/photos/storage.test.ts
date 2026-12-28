import { afterEach, expect, it, vi } from "vitest";
import { hasPhotos, photoFile, signedAt, uploadUrl, viewUrl } from "./storage";

afterEach(() => vi.unstubAllEnvs());
const setUp = () => {
  vi.stubEnv("PHOTOS_ENDPOINT", "https://storage.example");
  vi.stubEnv("PHOTOS_KEY_ID", "key");
  vi.stubEnv("PHOTOS_SECRET", "secret-word");
};

it("is off until it's set up", () => {
  vi.stubEnv("PHOTOS_ENDPOINT", "");
  expect(hasPhotos()).toBe(false);
  setUp();
  expect(hasPhotos()).toBe(true);
});

it("signs an upload for one JPEG of one size, for 10 minutes", async () => {
  setUp();
  const url = new URL(await uploadUrl(photoFile("AB", false), 1234));
  expect(url.pathname).toBe("/photos/ab.jpg");
  expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
  expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
  expect(url.href).not.toContain("secret-word");
});

it("gives the same link for a while, so a browser keeps the photo", async () => {
  setUp();
  expect(signedAt(Date.parse("2026-12-28T13:45:10Z"), 12)).toBe("20261228T120000Z");
  expect(signedAt(Date.parse("2026-12-28T11:59:59Z"), 1)).toBe("20261228T110000Z");
  expect(await viewUrl("a", true)).toBe(await viewUrl("a", true));
  expect(new URL(await viewUrl("a", false)).searchParams.get("X-Amz-Expires")).toBe("7200");
});
