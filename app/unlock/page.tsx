import { Suspense } from "react";
import { connection } from "next/server";
import { accessMode, NOT_SET_MESSAGE, safeNext } from "@/app/access/access";
import { UnlockForm } from "./unlock-form";

async function Unlock({ searchParams }: { searchParams: PageProps<"/unlock">["searchParams"] }) {
  // At request time, so the password setting is read on the server, never baked in at build time.
  await connection();
  const { next } = await searchParams;

  if (accessMode(process.env) === "misconfigured") {
    return <p className="text-red-600">{NOT_SET_MESSAGE}</p>;
  }
  return (
    <>
      <p className="text-zinc-500">Enter the password to open the grow log on this device.</p>
      <UnlockForm next={safeNext(typeof next === "string" ? next : undefined)} />
    </>
  );
}

export default function UnlockPage({ searchParams }: PageProps<"/unlock">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Grow Log</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <Unlock searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
