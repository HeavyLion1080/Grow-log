/** An answer as it was, with its dates as dates again. */
export function readAnswer<T>(answer: string): T {
  return JSON.parse(answer, (_, value) =>
    typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) ? new Date(value) : value,
  );
}
