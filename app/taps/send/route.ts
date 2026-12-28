import { accessError } from "@/app/access/require-access";
import { isId } from "@/app/notes/tag-checks";
import { db } from "@/db";
import { taps } from "@/db/schema";
import { pageOf } from "../tap-paths";

const KINDS = ["open", "tap", "save"] as const;

/** Takes the taps a device kept (T329). One sent twice counts once. */
export async function POST(request: Request) {
  if (await accessError()) return new Response("Locked", { status: 401 });
  const body = (await request.json().catch(() => null)) as { deviceId?: unknown; taps?: unknown } | null;
  const deviceId = String(body?.deviceId ?? "");
  if (!isId(deviceId) || !Array.isArray(body?.taps)) return new Response("Not readable", { status: 400 });
  const rows = (body.taps as Record<string, unknown>[]).slice(0, 200).flatMap((t) => {
    const at = new Date(String(t?.at));
    const kind = KINDS.find((k) => k === t?.kind);
    if (!isId(String(t?.id)) || Number.isNaN(at.getTime()) || !kind) return [];
    return [{ id: String(t.id), deviceId, at, kind, page: pageOf(String(t.page ?? "")), label: kind === "open" ? null : String(t.label ?? "").slice(0, 60) }];
  });
  try {
    if (rows.length > 0) await db.insert(taps).values(rows).onConflictDoNothing();
  } catch (err) {
    console.error("Saving taps failed", err);
    return new Response("Not saved", { status: 500 });
  }
  return new Response(null, { status: 204 });
}
