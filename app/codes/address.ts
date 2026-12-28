/**
 * The app's own web address, for printed codes (T138), or undefined if it isn't set or isn't a safe web
 * address. Only ever in Vercel's settings, never in the repo.
 */
export function appAddress(env: Record<string, string | undefined>): string | undefined {
  const url = URL.parse(env.APP_ADDRESS?.trim() ?? "");
  return url?.protocol === "https:" ? url.origin : undefined;
}
