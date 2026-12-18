import { describe, expect, it } from "vitest";
import {
  backupName,
  countDifferences,
  backupRefusal,
  formatCountsFile,
  parseConnection,
  parseCountsFile,
  parsePsqlCounts,
  pooledRefusal,
  restoreRefusal,
} from "./backup-target.mts";

const DIRECT = "postgresql://neondb_owner:s3cret@ep-cool-river-123456.us-east-2.aws.neon.tech/neondb?sslmode=require";

describe("parseConnection", () => {
  it("reads a direct Neon URL", () => {
    expect(parseConnection(DIRECT)).toEqual({
      connection: {
        host: "ep-cool-river-123456.us-east-2.aws.neon.tech",
        port: "5432",
        endpoint: "ep-cool-river-123456",
        database: "neondb",
        user: "neondb_owner",
        password: "s3cret",
      },
    });
  });

  it("takes it as Neon's console copies it for psql", () => {
    const parsed = parseConnection(`  psql '${DIRECT}'  `);
    expect("connection" in parsed && parsed.connection.endpoint).toBe("ep-cool-river-123456");
  });

  it("decodes a password with special characters", () => {
    const parsed = parseConnection("postgres://u:p%40ss%2Fw@h.example.com:6543/db");
    expect("connection" in parsed && parsed.connection).toMatchObject({ password: "p@ss/w", port: "6543" });
  });

  it("never puts the text in the error", () => {
    for (const bad of ["postgresql://u:s3cret@", "s3cret not a url", "https://u:s3cret@h/db", "postgresql://u@h/db"]) {
      const parsed = parseConnection(bad);
      expect("error" in parsed).toBe(true);
      expect(JSON.stringify(parsed)).not.toContain("s3cret");
    }
  });
});

describe("pooledRefusal", () => {
  it("refuses the pooled host", () => {
    expect(pooledRefusal("ep-cool-river-123456-pooler.us-east-2.aws.neon.tech")).toMatch(/pooled/);
  });

  it("takes the direct host", () => {
    expect(pooledRefusal("ep-cool-river-123456.us-east-2.aws.neon.tech")).toBeNull();
  });
});

describe("backupRefusal", () => {
  it("backs up anything but dev", () => {
    const env = { DEV_DATABASE_ENDPOINT: "ep-dev-1-pooler" };
    expect(backupRefusal("ep-live-1", env)).toBeNull();
    expect(backupRefusal("EP-DEV-1", env)).toMatch(/dev branch/);
    expect(backupRefusal("ep-live-1", {})).toMatch(/not set/);
  });
});

describe("restoreRefusal", () => {
  const env = { DEV_DATABASE_ENDPOINT: "ep-dev-1" };

  it("restores into another branch", () => {
    expect(restoreRefusal("ep-check-1", "ep-live-1", env)).toBeNull();
  });

  it("never restores into the database the backup came from", () => {
    expect(restoreRefusal("EP-LIVE-1", "ep-live-1", env)).toMatch(/came from/);
  });

  it("never restores into dev", () => {
    expect(restoreRefusal("ep-dev-1", "ep-live-1", env)).toMatch(/dev branch/);
  });

  it("refuses when it can't tell which branch is dev", () => {
    expect(restoreRefusal("ep-check-1", "ep-live-1", {})).toMatch(/not set/);
  });
});

describe("backupName", () => {
  it("uses the local date and time", () => {
    expect(backupName(new Date(2026, 11, 7, 9, 5, 3))).toBe("live-2026-12-07-090503");
  });
});

describe("counts", () => {
  const psql = "drizzle.__drizzle_migrations\t40\nlatest migration\tabc123\npublic.events\t12\n\n";

  it("reads psql's output", () => {
    expect([...parsePsqlCounts(psql)]).toEqual([
      ["drizzle.__drizzle_migrations", "40"],
      ["latest migration", "abc123"],
      ["public.events", "12"],
    ]);
  });

  it("reads back the file it writes", () => {
    const counts = parsePsqlCounts(psql);
    const text = formatCountsFile("ep-live-1", "neondb", new Date("2026-12-17T12:00:00Z"), counts);
    expect(parseCountsFile(text)).toEqual({ source: "ep-live-1", counts });
  });

  it("needs to know where the backup came from", () => {
    expect(parseCountsFile("public.events: 12\n")).toBeNull();
  });

  it("names every difference", () => {
    const expected = new Map([["public.events", "12"], ["public.batches", "3"], ["latest migration", "abc"]]);
    const actual = new Map([["public.events", "11"], ["latest migration", "abc"], ["public.extra", "0"]]);
    expect(countDifferences(expected, actual)).toEqual([
      "public.events: 12 in the backup, 11 after the restore",
      "public.batches: 3 in the backup, missing after the restore",
      "public.extra: not in the backup, 0 after the restore",
    ]);
    expect(countDifferences(expected, new Map(expected))).toEqual([]);
  });
});
