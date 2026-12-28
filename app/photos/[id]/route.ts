import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { accessError } from "@/app/access/require-access";
import { isId } from "@/app/notes/tag-checks";
import { db } from "@/db";
import { photos } from "@/db/schema";
import { hasPhotos, viewUrl } from "../storage";

/** Sends an unlocked device to a photo's signed link (T31). `?small` is the small copy. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (await accessError()) redirect("/unlock");
  const { id } = await params;
  if (!isId(id) || !hasPhotos()) return new Response("Not found", { status: 404 });
  const [photo] = await db.select({ removedAt: photos.removedAt }).from(photos).where(eq(photos.id, id));
  if (!photo || photo.removedAt) return new Response("Not found", { status: 404 });
  const url = await viewUrl(id, new URL(request.url).searchParams.has("small"));
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } });
}
