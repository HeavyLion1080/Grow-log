"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { pageOf, plainLabel } from "./tap-paths";

// Notes which page and button is tapped (T329), never what's typed. Kept on the device until there's
// signal, and sent when the app is put away or every 20 taps, so it never slows a tap down.

type Kept = { id: string; at: string; page: string; kind: "open" | "tap" | "save"; label?: string };
const KEY = "taps";
const MAX_KEPT = 500;
const SEND_AT = 20;

function read(): Kept[] {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept : [];
  } catch {
    return [];
  }
}
function write(kept: Kept[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept.slice(-MAX_KEPT)));
  } catch {
    // Full or blocked: counting taps is never worth an error.
  }
}

function deviceId(): string {
  let id = localStorage.getItem("device-id");
  if (!id) localStorage.setItem("device-id", (id = crypto.randomUUID()));
  return id;
}

let isSending = false;
async function send() {
  const batch = read().slice(0, 200);
  if (isSending || batch.length === 0) return;
  isSending = true;
  try {
    const answer = await fetch("/taps/send", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceId: deviceId(), taps: batch }) });
    // Ones that can't be read never will be, so they go too. Locked or no answer: kept for later.
    if (answer.ok || answer.status === 400) {
      const sent = new Set(batch.map((t) => t.id));
      write(read().filter((t) => !sent.has(t.id)));
    }
  } catch {
    // No signal. They're sent next time.
  } finally {
    isSending = false;
  }
}

function note(kind: Kept["kind"], label?: string) {
  const kept = [...read(), { id: crypto.randomUUID(), at: new Date().toISOString(), page: pageOf(location.pathname), kind, label }];
  write(kept);
  if (kept.length % SEND_AT === 0) void send();
}

/** What was tapped, in the app's own words. A box in a form only has its name, never what's in it. */
function labelOf(target: Element): { kind: "tap" | "save"; label: string } | undefined {
  const hit = target.closest("button, a, summary, select, input, textarea");
  if (!hit) return undefined;
  if (hit instanceof HTMLInputElement || hit instanceof HTMLSelectElement || hit instanceof HTMLTextAreaElement) {
    return { kind: "tap", label: `box: ${hit.name || hit.type}`.slice(0, 60) };
  }
  // A link to a batch or pheno has its name, so it says where it goes instead.
  const path = hit instanceof HTMLAnchorElement ? pageOf(hit.pathname) : "";
  // So does a row that folds open, and a choice in a list, which is a strain, zone or batch.
  const words = path.includes("[id]")
    ? `to ${path}`
    : hit.tagName === "SUMMARY"
      ? "a row that folds open"
      : hit.closest('[role="listbox"], [role="option"], [role="radiogroup"]')
        ? "a choice"
        : plainLabel(hit.textContent?.trim() || hit.getAttribute("aria-label") || "");
  const isSave = hit instanceof HTMLButtonElement && hit.type === "submit" && hit.form !== null;
  return { kind: isSave ? "save" : "tap", label: words };
}

export function CountTaps() {
  const path = usePathname();
  useEffect(() => {
    if (path !== "/unlock") note("open");
  }, [path]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || location.pathname === "/unlock") return;
      const found = labelOf(e.target);
      if (found) note(found.kind, found.label);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") void send();
    };
    // Before the app's own handlers, which can take the button away.
    document.addEventListener("click", onClick, true);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);
  return null;
}
