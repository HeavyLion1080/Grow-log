import { eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { isId } from "@/app/notes/tag-checks";
import { tapLinkClass } from "@/app/tap-size";
import { db } from "@/db";
import { tables } from "@/db/schema";

/** What a table's printed code opens (T138): the table, also after it was carried to another room (T66). */
async function OpenTable({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requirePageAccess();
  let table: typeof tables.$inferSelect | undefined;
  const seen = new Set<string>();
  for (let next: string | null = isId(id) ? id.toLowerCase() : null; next && !seen.has(next); next = table?.movedToTableId ?? null) {
    seen.add(next);
    [table] = await db.select().from(tables).where(eq(tables.id, next));
  }
  if (table) redirect(`/rooms/${table.roomId}/plants?table=${table.id}`);
  return (
    <p>
      This table isn&apos;t in the app any more, so its code can come off. Look for it in{" "}
      <Link href="/rooms" className={tapLinkClass}>Rooms</Link>.
    </p>
  );
}

export default function TableCodePage({ params }: PageProps<"/t/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <HomeLink />
      <Suspense fallback={<p className="text-zinc-500">Opening the table…</p>}>
        <OpenTable params={params} />
      </Suspense>
    </main>
  );
}
