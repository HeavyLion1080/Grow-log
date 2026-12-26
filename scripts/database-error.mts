/**
 * Why the database refused a save, for the seed and the import. Drizzle's own message is only the
 * query and every value in it: the reason, e.g. which rule was broken, is on the error inside it.
 */
export function databaseReason(err: unknown): string {
  let inner = err;
  while (inner instanceof Error && inner.cause instanceof Error) inner = inner.cause;
  if (!(inner instanceof Error)) return String(inner);
  // Still Drizzle's own, with nothing inside: leave the query out.
  const message = inner.message.startsWith("Failed query:") ? "a query failed" : inner.message;
  const { constraint } = inner as { constraint?: unknown };
  const isNamed = typeof constraint !== "string" || message.includes(constraint);
  return isNamed ? message : `${message} (${constraint})`;
}
