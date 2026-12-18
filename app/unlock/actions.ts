"use server";

// The only server action without accessError(): it's how a device gets access (T74).
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  ACCESS_COOKIE,
  accessCookieOptions,
  accessMode,
  accessToken,
  NOT_SET_MESSAGE,
  safeNext,
  tokenMatches,
} from "@/app/access/access";

export type UnlockState = { error?: string };

/** Checks the shared password and keeps this device unlocked until it changes. */
export async function unlock(_prev: UnlockState, formData: FormData): Promise<UnlockState> {
  const mode = accessMode(process.env);
  if (mode === "misconfigured") return { error: NOT_SET_MESSAGE };
  const next = safeNext(String(formData.get("next") ?? ""));
  if (mode === "open") redirect(next);

  const password = process.env.SITE_PASSWORD ?? "";
  const typed = String(formData.get("password") ?? "");
  // Compare signatures, never the raw strings, so the check takes the same time either way.
  if (!typed.trim() || !tokenMatches(accessToken(typed), password)) {
    // Slows down guessing a little. Real limits on attempts come with logins (T34).
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return { error: "Wrong password." };
  }

  (await cookies()).set(ACCESS_COOKIE, accessToken(password), accessCookieOptions(process.env));
  redirect(next);
}
