import { redirect } from "next/navigation";
import { accessError } from "@/app/access/require-access";
import { blankSheet } from "../blank-sheet";

/** The blank entry sheet (T75). Made here, so its columns are always the ones the import reads. */
export async function GET() {
  if (await accessError()) redirect("/unlock");
  return new Response(new Uint8Array(blankSheet()), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="Grow Log sheet.xlsx"',
      "Cache-Control": "private, no-store",
    },
  });
}
