import { redirect } from "next/navigation";
import { accessError } from "@/app/access/require-access";
import { dayIn } from "@/app/batches/event-time";
import { EXPORT_FILES, momentIn } from "../export-files";

/** One of the grower's files to keep (T321). `?timeZone` is the device's, so its times are the grower's. */
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  if (await accessError()) redirect("/unlock");
  const { file } = await params;
  if (!Object.hasOwn(EXPORT_FILES, file)) return new Response("Not found", { status: 404 });
  const timeZone = new URL(request.url).searchParams.get("timeZone") ?? "UTC";
  let today: string;
  try {
    today = dayIn(timeZone, new Date());
  } catch {
    return new Response("Unknown time zone", { status: 400 });
  }
  return new Response(await EXPORT_FILES[file](momentIn(timeZone)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="grow-log-${file}-${today}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
