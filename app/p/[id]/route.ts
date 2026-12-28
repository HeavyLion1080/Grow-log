import { redirect } from "next/navigation";
import { accessError } from "@/app/access/require-access";
import { loadSettings } from "@/app/settings/load-settings";

/**
 * What a plant's printed code opens (T138). A path of its own that never changes, so the plant's page
 * can, and so a scan can open the log form at once. The proxy sends a locked device to unlock first.
 */
export async function GET(_request: Request, { params }: RouteContext<"/p/[id]">) {
  if (await accessError()) return new Response("Locked", { status: 401 });
  const { scanOpensForm } = await loadSettings();
  redirect(`/plants/${encodeURIComponent((await params).id)}${scanOpensForm ? "?log" : ""}`);
}
