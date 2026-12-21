import { describe, expect, it } from "vitest";
import { directUrl, migrateUrl, migrationReport, skippedMigrations } from "./migrate-target.mts";

describe("migrateUrl", () => {
  it("skips local builds and preview builds", () => {
    expect(migrateUrl({ DATABASE_URL: "postgres://dev" }, false)).toBeNull();
    expect(migrateUrl({ VERCEL_ENV: "preview", DATABASE_URL: "postgres://dev" }, false)).toBeNull();
    expect(migrateUrl({ VERCEL_ENV: "development", DATABASE_URL: "postgres://dev" }, false)).toBeNull();
  });

  const pooled = "postgresql://u:p@ep-live-main-222222-pooler.us-east-2.aws.neon.tech/neondb";
  const direct = "postgresql://u:p@ep-live-main-222222.us-east-2.aws.neon.tech/neondb";
  const other = "postgresql://u:p@ep-dev-branch-111111.us-east-2.aws.neon.tech/neondb";

  it("migrates the production database", () => {
    expect(migrateUrl({ VERCEL_ENV: "production", DATABASE_URL: pooled }, false)).toBe(pooled);
  });

  it("prefers the unpooled URL of the same database", () => {
    expect(migrateUrl({ VERCEL_ENV: "production", DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: direct }, false)).toBe(
      direct,
    );
  });

  it("fails when the unpooled URL is another database than the app's", () => {
    expect(() =>
      migrateUrl({ VERCEL_ENV: "production", DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: other }, false),
    ).toThrow(/not the app's database/);
  });

  it("names the setting that isn't a valid URL, without the URL", () => {
    const bad = "postgresql:/u:s3cret@ep-live-main-222222.us-east-2.aws.neon.tech/neondb";
    const env = { VERCEL_ENV: "production", DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: pooled };
    expect(() => migrateUrl({ ...env, DATABASE_URL: bad }, false)).toThrow(/^DATABASE_URL is not a valid URL\.$/);
    expect(() => migrateUrl({ ...env, DATABASE_URL_UNPOOLED: bad }, false)).toThrow(
      /^DATABASE_URL_UNPOOLED is not a valid URL\.$/,
    );
  });

  it("refuses a production build on a computer, where .env.local is", () => {
    expect(() => migrateUrl({ VERCEL_ENV: "production", DATABASE_URL: pooled }, true)).toThrow(/on a computer/);
    expect(() =>
      migrateUrl({ VERCEL_ENV: "production", DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: direct }, true),
    ).toThrow(/on a computer/);
  });

  it("still just skips a local or preview build where .env.local is", () => {
    expect(migrateUrl({ DATABASE_URL: "postgres://dev" }, true)).toBeNull();
    expect(migrateUrl({ VERCEL: "1", VERCEL_ENV: "development", DATABASE_URL: "postgres://dev" }, true)).toBeNull();
    expect(migrateUrl({ VERCEL_ENV: "preview", DATABASE_URL: "postgres://dev" }, true)).toBeNull();
  });

  it("fails a production build without a database URL", () => {
    expect(() => migrateUrl({ VERCEL_ENV: "production" }, false)).toThrow(/DATABASE_URL is not set/);
    expect(() => migrateUrl({ VERCEL_ENV: "production", DATABASE_URL: " " }, false)).toThrow(/not set/);
    expect(() => migrateUrl({ VERCEL_ENV: "production", DATABASE_URL_UNPOOLED: direct }, false)).toThrow(/not set/);
  });
});

describe("migrationReport", () => {
  const journal = [
    { when: 100, tag: "0000_create_users" },
    { when: 200, tag: "0001_default_user" },
    { when: 300, tag: "0002_rooms" },
  ];

  it("names the migrations this deploy applied, oldest first", () => {
    expect(migrationReport(journal, ["100"], ["300", "100", "200"])).toBe(
      "Applied 2: 0001_default_user, 0002_rooms. 3 migrations applied in total.",
    );
  });

  it("says when there were none", () => {
    expect(migrationReport(journal, ["100", "200"], ["100", "200"])).toBe(
      "No new migrations. 2 migrations applied in total.",
    );
  });

  it("still reports one that isn't in the journal", () => {
    expect(migrationReport(journal, [], [400])).toMatch(/^Applied 1: one from 1970/);
  });
});

describe("directUrl", () => {
  it("takes the pooler out of the host, and leaves a direct URL as it is", () => {
    const pooled = "postgresql://u:p@ep-live-main-222222-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
    const direct = "postgresql://u:p@ep-live-main-222222.us-east-2.aws.neon.tech/neondb?sslmode=require";
    expect(directUrl(pooled)).toBe(direct);
    expect(directUrl(direct)).toBe(direct);
  });
});

describe("skippedMigrations", () => {
  const journal = [
    { when: 100, tag: "0000_a" },
    { when: 200, tag: "0001_b" },
    { when: 300, tag: "0002_c" },
  ];

  it("names one that's older than the newest applied but not applied itself", () => {
    expect(skippedMigrations(journal, ["100", "300"])).toEqual(["0001_b"]);
  });

  it("is empty for a normal deploy, a new database, or one that's up to date", () => {
    expect(skippedMigrations(journal, ["100"])).toEqual([]);
    expect(skippedMigrations(journal, [])).toEqual([]);
    expect(skippedMigrations(journal, [100, 200, 300])).toEqual([]);
  });
});
