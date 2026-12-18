import { describe, expect, it } from "vitest";
import { accessMode, accessToken, hasAccess, safeNext, tokenMatches } from "./access";

describe("accessMode", () => {
  it("is locked whenever a password is set", () => {
    expect(accessMode({ SITE_PASSWORD: "long pass phrase", NODE_ENV: "production" })).toBe("locked");
    expect(accessMode({ SITE_PASSWORD: "long pass phrase", NODE_ENV: "development" })).toBe("locked");
  });

  it("is open without a password only under next dev", () => {
    expect(accessMode({ NODE_ENV: "development" })).toBe("open");
    expect(accessMode({ NODE_ENV: "development", SITE_PASSWORD: "  " })).toBe("open");
  });

  it("stays shut without a password anywhere else, also with VERCEL_ENV pulled onto a computer", () => {
    expect(accessMode({ NODE_ENV: "production" })).toBe("misconfigured");
    expect(accessMode({ NODE_ENV: "production", VERCEL_ENV: "production" })).toBe("misconfigured");
    expect(accessMode({})).toBe("misconfigured");
  });
});

describe("tokens", () => {
  it("never holds the password", () => {
    expect(accessToken("long pass phrase")).not.toContain("long");
  });

  it("matches only the same password", () => {
    const token = accessToken("long pass phrase");
    expect(tokenMatches(token, "long pass phrase")).toBe(true);
    expect(tokenMatches(token, "another pass phrase")).toBe(false);
    expect(tokenMatches(undefined, "long pass phrase")).toBe(false);
    expect(tokenMatches("", "long pass phrase")).toBe(false);
    expect(tokenMatches("short", "long pass phrase")).toBe(false);
  });

  it("ignores spaces around the password, like a pasted one", () => {
    expect(tokenMatches(accessToken(" long pass phrase\n"), "long pass phrase")).toBe(true);
  });
});

describe("hasAccess", () => {
  const env = { SITE_PASSWORD: "long pass phrase", NODE_ENV: "production" };

  it("needs the right cookie when locked", () => {
    expect(hasAccess(env, accessToken("long pass phrase"))).toBe(true);
    expect(hasAccess(env, accessToken("wrong"))).toBe(false);
    expect(hasAccess(env, undefined)).toBe(false);
  });

  it("signs every device out when the password changes", () => {
    const old = accessToken("long pass phrase");
    expect(hasAccess({ ...env, SITE_PASSWORD: "new pass phrase" }, old)).toBe(false);
  });

  it("lets nobody in without a password outside next dev, not even with an old cookie", () => {
    expect(hasAccess({ NODE_ENV: "production" }, accessToken(""))).toBe(false);
    expect(hasAccess({ NODE_ENV: "production" }, accessToken("long pass phrase"))).toBe(false);
  });

  it("lets everyone in under next dev without a password", () => {
    expect(hasAccess({ NODE_ENV: "development" }, undefined)).toBe(true);
  });
});

describe("safeNext", () => {
  it("keeps a path on this site with its query", () => {
    expect(safeNext("/batches")).toBe("/batches");
    expect(safeNext("/batches/abc?x=1")).toBe("/batches/abc?x=1");
  });

  it("goes home for anything else", () => {
    for (const bad of [
      null,
      undefined,
      "",
      "batches",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "javascript:alert(1)",
      "/unlock",
      "/unlock?next=/x",
    ]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});
