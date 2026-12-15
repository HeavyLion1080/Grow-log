import { useSyncExternalStore } from "react";

/** Today on this device, as YYYY-MM-DD. */
function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const noSubscribe = () => () => {};

/** Today on this device. Empty on the server, which doesn't know the device's time zone. */
export function useToday(): string {
  return useSyncExternalStore(noSubscribe, localToday, () => "");
}

/** This device's time zone, e.g. "America/New_York". Sent with forms so the server knows what "today" is. */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
