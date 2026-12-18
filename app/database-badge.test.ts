import { describe, expect, it } from "vitest";
import { BADGE_TEXT, databaseBadge } from "./database-badge";

const devPooled = "postgresql://u:s3cret@ep-dev-branch-111111-pooler.us-east-2.aws.neon.tech/neondb";
const devDirect = "postgresql://u:s3cret@ep-dev-branch-111111.us-east-2.aws.neon.tech/neondb";
const live = "postgresql://u:s3cret@ep-live-main-222222-pooler.us-east-2.aws.neon.tech/neondb";
const DEV = "ep-dev-branch-111111";

describe("databaseBadge", () => {
  it("shows the test strip on the dev branch, pooled or direct", () => {
    expect(databaseBadge({ DATABASE_URL: devPooled, DEV_DATABASE_ENDPOINT: DEV })).toBe("dev");
    expect(databaseBadge({ DATABASE_URL: devDirect, DEV_DATABASE_ENDPOINT: DEV })).toBe("dev");
    expect(databaseBadge({ DATABASE_URL: devPooled, DEV_DATABASE_ENDPOINT: `${DEV}-pooler` })).toBe("dev");
  });

  it("shows the test strip on a Vercel preview on dev", () => {
    expect(databaseBadge({ VERCEL_ENV: "preview", DATABASE_URL: devPooled, DEV_DATABASE_ENDPOINT: DEV })).toBe("dev");
  });

  it("checks for dev before production, so a production build on dev still shows it", () => {
    expect(databaseBadge({ VERCEL_ENV: "production", DATABASE_URL: devPooled, DEV_DATABASE_ENDPOINT: DEV })).toBe(
      "dev",
    );
  });

  it("shows nothing on the live site, with or without the dev setting", () => {
    expect(databaseBadge({ VERCEL_ENV: "production", DATABASE_URL: live })).toBeNull();
    expect(databaseBadge({ VERCEL_ENV: "production", DATABASE_URL: live, DEV_DATABASE_ENDPOINT: DEV })).toBeNull();
  });

  it("says not checked when the dev setting is missing or the URL can't be read", () => {
    expect(databaseBadge({ VERCEL_ENV: "preview", DATABASE_URL: devPooled })).toBe("unchecked");
    expect(databaseBadge({ DATABASE_URL: devPooled, DEV_DATABASE_ENDPOINT: "  " })).toBe("unchecked");
    expect(databaseBadge({ DEV_DATABASE_ENDPOINT: DEV })).toBe("unchecked");
    expect(databaseBadge({ DATABASE_URL: "postgresql://u:s3cret@", DEV_DATABASE_ENDPOINT: DEV })).toBe("unchecked");
  });

  it("says not the test database when the setting is there but the database is another one", () => {
    expect(databaseBadge({ VERCEL_ENV: "preview", DATABASE_URL: live, DEV_DATABASE_ENDPOINT: DEV })).toBe("not-dev");
    expect(databaseBadge({ DATABASE_URL: live, DEV_DATABASE_ENDPOINT: DEV })).toBe("not-dev");
  });

  it("never puts a URL, endpoint or password in the strip", () => {
    for (const text of Object.values(BADGE_TEXT)) {
      expect(text).not.toMatch(/ep-|postgres|s3cret|neon\.tech/);
    }
  });
});
