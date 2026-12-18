// Sends a locked device to /unlock (T74) and keeps an unlocked one's cookie fresh. A convenience only:
// the real lock is `accessError()` in every server action and `requirePageAccess()` in every page
// (app/access/require-access.ts), since a server action can be posted to any path.
import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, accessCookieOptions, accessMode, hasAccess, safeNext } from "@/app/access/access";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  const unlocked = hasAccess(process.env, token);
  const isUnlockPage = pathname === "/unlock";
  const isRead = request.method === "GET" || request.method === "HEAD";

  if (unlocked) {
    if (isUnlockPage && isRead) {
      return NextResponse.redirect(new URL(safeNext(request.nextUrl.searchParams.get("next")), request.url));
    }
    const response = NextResponse.next();
    // Set again on every page load, so a device in use never reaches the 400-day limit.
    if (isRead && token && accessMode(process.env) === "locked") {
      response.cookies.set(ACCESS_COOKIE, token, accessCookieOptions(process.env));
    }
    return response;
  }

  // The unlock page and its form, and every server action, which answers "locked" in its own form
  // instead of an error screen, so what was typed stays.
  const isAction = request.method === "POST" && request.headers.has("next-action");
  if (isUnlockPage || isAction) return NextResponse.next();

  if (isRead) {
    const url = new URL("/unlock", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return new NextResponse("Locked", { status: 401 });
}

export const config = {
  // Everything but Next's own files and the icons. Each entry is anchored, so /unlocked or
  // /favicon.icox still run the proxy.
  matcher: ["/((?!_next/static/|_next/image(?:/|$)|favicon\\.ico$|robots\\.txt$).*)"],
};
