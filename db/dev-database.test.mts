import { describe, expect, it } from "vitest";
import { databaseEndpoint, devRefusal, devUrlRefusal, isOnComputer } from "./dev-database.mts";

const devPooled = "postgresql://u:s3cret@ep-dev-branch-111111-pooler.us-east-2.aws.neon.tech/neondb";
const devDirect = "postgresql://u:s3cret@ep-dev-branch-111111.us-east-2.aws.neon.tech/neondb";
const live = "postgresql://u:s3cret@ep-live-main-222222-pooler.us-east-2.aws.neon.tech/neondb";

describe("databaseEndpoint", () => {
  it("gives the pooled and direct URLs the same endpoint", () => {
    expect(databaseEndpoint(devPooled)).toBe("ep-dev-branch-111111");
    expect(databaseEndpoint(devDirect)).toBe("ep-dev-branch-111111");
  });

  it("gives null for a URL it can't read, instead of an error with the password in it", () => {
    expect(databaseEndpoint("postgresql://u:s3cret@")).toBeNull();
    expect(databaseEndpoint("not a url s3cret")).toBeNull();
  });
});

describe("devRefusal", () => {
  const dev = { DEV_DATABASE_ENDPOINT: "ep-dev-branch-111111" };

  it("allows the dev branch, pooled or direct", () => {
    expect(devRefusal(databaseEndpoint(devPooled)!, dev)).toBeNull();
    expect(devRefusal(databaseEndpoint(devDirect)!, dev)).toBeNull();
  });

  it("ignores spaces and capitals in the setting", () => {
    expect(devRefusal("ep-dev-branch-111111", { DEV_DATABASE_ENDPOINT: "  EP-Dev-Branch-111111 \n" })).toBeNull();
  });

  it("accepts a setting copied with -pooler on the end", () => {
    expect(devRefusal("ep-dev-branch-111111", { DEV_DATABASE_ENDPOINT: "ep-dev-branch-111111-pooler" })).toBeNull();
  });

  it("refuses any other database, such as live, and says what it won't do", () => {
    expect(devRefusal(databaseEndpoint(live)!, dev)).toMatch(/not the dev branch.*can be reset/);
    expect(devRefusal(databaseEndpoint(live)!, dev, "No migrating.")).toMatch(/not the dev branch \(ep-dev-branch-111111\)\. No migrating\.$/);
  });

  it("refuses when the setting is missing or empty", () => {
    expect(devRefusal("ep-dev-branch-111111", {})).toMatch(/DEV_DATABASE_ENDPOINT is not set/);
    expect(devRefusal("ep-dev-branch-111111", { DEV_DATABASE_ENDPOINT: "  " })).toMatch(/not set/);
  });

  it("refuses a mistyped setting", () => {
    expect(devRefusal("ep-dev-branch-111111", { DEV_DATABASE_ENDPOINT: "ep-dev-branch-11111" })).toMatch(/not the dev branch/);
  });
});

describe("devUrlRefusal", () => {
  const env = { DEV_DATABASE_ENDPOINT: "ep-dev-branch-111111" };

  it("allows DATABASE_URL on the dev branch", () => {
    expect(devUrlRefusal({ ...env, DATABASE_URL: devPooled }, "x")).toBeNull();
    expect(devUrlRefusal({ ...env, DATABASE_URL: ` ${devDirect} ` }, "x")).toBeNull();
  });

  it("refuses live", () => {
    expect(devUrlRefusal({ ...env, DATABASE_URL: live }, "No app.")).toMatch(/ep-live-main-222222.*No app\.$/);
  });

  it("refuses a missing DATABASE_URL", () => {
    expect(devUrlRefusal(env, "x")).toMatch(/DATABASE_URL is not set/);
    expect(devUrlRefusal({ ...env, DATABASE_URL: " " }, "x")).toMatch(/DATABASE_URL is not set/);
  });

  it("refuses a URL it can't read without printing it", () => {
    const r = devUrlRefusal({ ...env, DATABASE_URL: "postgresql://u:s3cret@" }, "x");
    expect(r).toMatch(/not a valid URL/);
    expect(r).not.toContain("s3cret");
  });

  it("refuses without DEV_DATABASE_ENDPOINT, even for a good URL", () => {
    expect(devUrlRefusal({ DATABASE_URL: devPooled }, "x")).toMatch(/DEV_DATABASE_ENDPOINT is not set/);
  });
});

describe("isOnComputer", () => {
  it("is true under next dev, and under next start with an .env.local", () => {
    expect(isOnComputer({ NODE_ENV: "development" }, false)).toBe(true);
    expect(isOnComputer({ NODE_ENV: "production" }, true)).toBe(true);
  });

  it("is false on Vercel, which never has an .env.local, also with what vercel env pull writes", () => {
    expect(isOnComputer({ NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production" }, false)).toBe(false);
  });
});
