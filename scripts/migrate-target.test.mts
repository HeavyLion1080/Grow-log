import { describe, expect, it } from "vitest";
import { migrateUrl } from "./migrate-target.mts";

describe("migrateUrl", () => {
  it("skips local builds and preview builds", () => {
    expect(migrateUrl({ DATABASE_URL: "postgres://dev" })).toBeNull();
    expect(migrateUrl({ VERCEL_ENV: "preview", DATABASE_URL: "postgres://dev" })).toBeNull();
    expect(migrateUrl({ VERCEL_ENV: "development", DATABASE_URL: "postgres://dev" })).toBeNull();
  });

  const pooled = "postgresql://u:p@ep-live-main-222222-pooler.us-east-2.aws.neon.tech/neondb";
  const direct = "postgresql://u:p@ep-live-main-222222.us-east-2.aws.neon.tech/neondb";
  const other = "postgresql://u:p@ep-dev-branch-111111.us-east-2.aws.neon.tech/neondb";

  it("migrates the production database", () => {
    expect(migrateUrl({ VERCEL_ENV: "production", DATABASE_URL: pooled })).toBe(pooled);
  });

  it("prefers the unpooled URL of the same database", () => {
    expect(migrateUrl({ VERCEL_ENV: "production", DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: direct })).toBe(
      direct,
    );
  });

  it("fails when the unpooled URL is another database than the app's", () => {
    expect(() =>
      migrateUrl({ VERCEL_ENV: "production", DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: other }),
    ).toThrow(/not the app's database/);
  });

  it("fails a production build without a database URL", () => {
    expect(() => migrateUrl({ VERCEL_ENV: "production" })).toThrow(/DATABASE_URL is not set/);
    expect(() => migrateUrl({ VERCEL_ENV: "production", DATABASE_URL: " " })).toThrow(/not set/);
    expect(() => migrateUrl({ VERCEL_ENV: "production", DATABASE_URL_UNPOOLED: direct })).toThrow(/not set/);
  });
});
