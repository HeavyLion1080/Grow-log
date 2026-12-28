import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { SizeCard } from "./card";

async function Card() {
  await connection();
  await requirePageAccess();
  return <SizeCard />;
}

export default function CardPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6 print:max-w-none print:p-0">
      <div className="print:hidden"><HomeAndBack href="/photos">Back to Photos</HomeAndBack></div>
      <h1 className="text-2xl font-semibold print:hidden">A card to show the size</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Card /></Suspense>
    </main>
  );
}
