import { HomeAndBack } from "@/app/home-link";

/** Replaces the whole page, so it needs its own links back. */
export default function BatchNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/batches">Back to Batches</HomeAndBack>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Batch not found</h1>
        <p>There is no batch at this address.</p>
      </div>
    </main>
  );
}
