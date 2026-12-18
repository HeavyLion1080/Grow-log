// The shared password that locks the app (T74). Pure, so it can be tested without a server.
// Real logins replace this in T34.
import { createHmac, timingSafeEqual } from "node:crypto";

export const ACCESS_COOKIE = "grow_log_access";
// 400 days, the longest a browser keeps a cookie. The proxy sets it again on every page load, so a
// device in use stays unlocked until the password changes.
export const ACCESS_MAX_AGE = 400 * 24 * 60 * 60;
export const LOCKED_MESSAGE = "This device is locked. Reload the page and enter the password.";
export const NOT_SET_MESSAGE =
  "The site password (SITE_PASSWORD) is not set, so the app stays locked. Set it in Vercel and redeploy.";

export type AccessMode = "open" | "locked" | "misconfigured";

/**
 * "locked": SITE_PASSWORD is set, so a device needs it. "open": no password, under `next dev` only
 * (NODE_ENV is "development" only there). "misconfigured": no password anywhere else, e.g. on Vercel,
 * so the app stays shut instead of open. Not keyed on VERCEL_ENV: `vercel env pull` writes it locally.
 */
export function accessMode(env: Record<string, string | undefined>): AccessMode {
  if (env.SITE_PASSWORD?.trim()) return "locked";
  return env.NODE_ENV === "development" ? "open" : "misconfigured";
}

/** What the cookie holds: a signature made with the password, never the password itself. */
export function accessToken(password: string): string {
  return createHmac("sha256", password.trim()).update("grow-log-access-v1").digest("base64url");
}

/** How the cookie is set: never readable by scripts, and only sent over HTTPS outside `next dev`. */
export function accessCookieOptions(env: Record<string, string | undefined>) {
  return {
    httpOnly: true,
    secure: env.NODE_ENV !== "development",
    sameSite: "lax" as const,
    path: "/",
    maxAge: ACCESS_MAX_AGE,
  };
}

/** Does a cookie (or a typed password's token) match the password? Constant time. */
export function tokenMatches(token: string | undefined, password: string): boolean {
  if (!token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(accessToken(password));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Can this device see and save? */
export function hasAccess(env: Record<string, string | undefined>, token: string | undefined): boolean {
  const mode = accessMode(env);
  if (mode === "open") return true;
  if (mode === "misconfigured") return false;
  return tokenMatches(token, env.SITE_PASSWORD ?? "");
}

/**
 * Where to go after unlocking: a path on this site only, never another site. Parsed as a URL, since
 * browsers drop tabs and newlines, so "/\t/evil.com" would become "//evil.com".
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/")) return "/";
  const base = "http://grow-log.invalid";
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    return "/";
  }
  if (url.origin !== base) return "/";
  if (url.pathname === "/unlock" || url.pathname.startsWith("/unlock/")) return "/";
  return url.pathname + url.search;
}
