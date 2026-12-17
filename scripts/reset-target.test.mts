import { describe, expect, it } from "vitest";
import { describeDatabase, devRefusal, refusal } from "./reset-target.mts";

describe("describeDatabase", () => {
  it("reads a pooled Neon URL without the password", () => {
    const url =
      "postgresql://neondb_owner:s3cret@ep-cool-river-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
    const target = describeDatabase(url);
    expect(target).toEqual({
      host: "ep-cool-river-123456-pooler.us-east-2.aws.neon.tech",
      endpoint: "ep-cool-river-123456",
      database: "neondb",
      user: "neondb_owner",
    });
    expect(JSON.stringify(target)).not.toContain("s3cret");
  });

  it("gives a direct URL the same endpoint as the pooled one", () => {
    const target = describeDatabase(
      "postgresql://neondb_owner:s3cret@ep-cool-river-123456.us-east-2.aws.neon.tech/neondb",
    );
    expect(target.endpoint).toBe("ep-cool-river-123456");
  });

  it("uses the first part of the host when it isn't Neon", () => {
    expect(describeDatabase("postgres://u:p@localhost:5432/db")).toEqual({
      host: "localhost",
      endpoint: "localhost",
      database: "db",
      user: "u",
    });
  });
});

describe("refusal", () => {
  it("runs in a terminal", () => {
    expect(refusal({ isTTY: true, env: {} })).toBeNull();
  });

  it("refuses on Vercel and in CI, even with a terminal", () => {
    expect(refusal({ isTTY: true, env: { VERCEL: "1" } })).toMatch(/Vercel/);
    expect(refusal({ isTTY: true, env: { CI: "true" } })).toMatch(/CI/);
  });

  it("refuses without a terminal", () => {
    expect(refusal({ isTTY: false, env: {} })).toMatch(/terminal/);
  });
});

describe("devRefusal", () => {
  const dev = { DEV_DATABASE_ENDPOINT: "ep-dev-branch-111111" };

  it("allows the dev branch, pooled or direct", () => {
    const pooled = describeDatabase("postgresql://u:p@ep-dev-branch-111111-pooler.us-east-2.aws.neon.tech/neondb");
    const direct = describeDatabase("postgresql://u:p@ep-dev-branch-111111.us-east-2.aws.neon.tech/neondb");
    expect(devRefusal(pooled.endpoint, dev)).toBeNull();
    expect(devRefusal(direct.endpoint, dev)).toBeNull();
  });

  it("ignores spaces and capitals in the setting", () => {
    expect(devRefusal("ep-dev-branch-111111", { DEV_DATABASE_ENDPOINT: "  EP-Dev-Branch-111111 \n" })).toBeNull();
  });

  it("accepts a setting copied with -pooler on the end", () => {
    expect(devRefusal("ep-dev-branch-111111", { DEV_DATABASE_ENDPOINT: "ep-dev-branch-111111-pooler" })).toBeNull();
  });

  it("refuses any other database, such as live", () => {
    const live = describeDatabase("postgresql://u:p@ep-live-main-222222-pooler.us-east-2.aws.neon.tech/neondb");
    expect(devRefusal(live.endpoint, dev)).toMatch(/not the dev branch/);
  });

  it("refuses when the setting is missing or empty", () => {
    expect(devRefusal("ep-dev-branch-111111", {})).toMatch(/DEV_DATABASE_ENDPOINT is not set/);
    expect(devRefusal("ep-dev-branch-111111", { DEV_DATABASE_ENDPOINT: "  " })).toMatch(/not set/);
  });

  it("refuses a mistyped setting", () => {
    expect(devRefusal("ep-dev-branch-111111", { DEV_DATABASE_ENDPOINT: "ep-dev-branch-11111" })).toMatch(/not the dev branch/);
  });
});
