import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Grow Log</h1>
      <Link href="/batches" className="underline">
        Batches
      </Link>
      <Link href="/rooms" className="underline">
        Rooms
      </Link>
      <Link href="/strains" className="underline">
        Strains
      </Link>
    </main>
  );
}
