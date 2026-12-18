// The real lock (T74). Every server action starts with `accessError()` and every page's data with
// `requirePageAccess()`. The proxy (proxy.ts) only sends locked pages to /unlock: a server action
// can be posted to any page, including /unlock, so the proxy alone doesn't protect saves.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ACCESS_COOKIE, accessMode, hasAccess, LOCKED_MESSAGE, NOT_SET_MESSAGE } from "./access";

async function allowed(): Promise<boolean> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  return hasAccess(process.env, token);
}

/**
 * Null if this device may save, otherwise the message to show. Returned, not thrown, so the form
 * shows it and keeps what was typed (production hides a thrown action's message).
 */
export async function accessError(): Promise<string | null> {
  if (await allowed()) return null;
  return accessMode(process.env) === "misconfigured" ? NOT_SET_MESSAGE : LOCKED_MESSAGE;
}

/** Sends a locked device to the unlock page before any data is loaded. */
export async function requirePageAccess(): Promise<void> {
  if (!(await allowed())) redirect("/unlock");
}
