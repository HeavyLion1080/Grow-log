/** True for a Postgres unique or exclusion violation on this constraint, possibly wrapped by Drizzle. */
export function isUniqueViolation(err: unknown, constraint: string): boolean {
  for (let e: unknown = err; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const { code, constraint: c } = e as { code?: string; constraint?: string };
    if ((code === "23505" || code === "23P01") && c === constraint) return true;
  }
  return false;
}
