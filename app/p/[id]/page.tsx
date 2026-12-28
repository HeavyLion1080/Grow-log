import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { loadSettings } from "@/app/settings/load-settings";

/**
 * What a plant's printed code opens (T138). A path of its own that never changes, so the plant's page
 * can, and so a scan can open the log form at once. A page, not a route handler: right after unlocking,
 * Next would show the plant while the address stays here, and a save would then be sent to this path.
 */
async function OpenPlant({ params }: { params: Promise<{ id: string }> }): Promise<null> {
  const { id } = await params;
  await connection();
  await requirePageAccess();
  const { scanOpensForm } = await loadSettings();
  redirect(`/plants/${encodeURIComponent(id)}${scanOpensForm ? "?log" : ""}`);
}

export default function PlantCodePage({ params }: PageProps<"/p/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <HomeLink />
      <Suspense fallback={<p className="text-zinc-500">Opening the plant…</p>}>
        <OpenPlant params={params} />
      </Suspense>
    </main>
  );
}
