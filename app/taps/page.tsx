import { desc } from "drizzle-orm";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { db } from "@/db";
import { taps } from "@/db/schema";
import { buttonCounts, pagePairs, walks, type Tap } from "./tap-paths";

const times = (n: number) => (n === 1 ? "once" : `${n} times`);
const tapCount = (n: number) => (n === 1 ? "1 tap" : `${n} taps`);

function List({ title, about, rows }: { title: string; about: string; rows: ReactNode[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-medium">{title}</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{about}</p>
      {rows.length === 0 ? (
        <p className="text-zinc-500">Nothing yet.</p>
      ) : (
        <ol className="flex flex-col gap-2 text-sm">
          {rows.map((row, i) => (
            <li key={i} className="border-l-2 border-zinc-300 pl-3 dark:border-zinc-700">{row}</li>
          ))}
        </ol>
      )}
    </section>
  );
}

async function LoadedTaps() {
  await connection();
  await requirePageAccess();
  // The newest, about a month of daily use, so the page stays quick.
  const rows = (await db.select().from(taps).orderBy(desc(taps.at)).limit(20_000)) as Tap[];
  const buttons = buttonCounts(rows);
  return (
    <>
      <List
        title="Ways to a save"
        about="What you do most, and how many taps it usually takes. The ones at the top with many taps are worth shortening."
        rows={walks(rows).slice(0, 30).map((w) => <>{w.path} · {times(w.times)} · {tapCount(w.taps)}</>)}
      />
      <List
        title="Pages opened after each other"
        about="Pages you often go between could link to each other."
        rows={pagePairs(rows).slice(0, 20).map((p) => <>{p.pages[0]} and {p.pages[1]} · {times(p.times)}</>)}
      />
      <List title="Most used buttons" about="Everything tapped, most often first." rows={buttons.slice(0, 30).map((b) => <>{b.page}: {b.label} · {times(b.times)}</>)} />
      <List
        title="Least used buttons"
        about="Used, but hardly. These could give up their place. Ones never tapped aren't here."
        rows={buttons.slice(30).reverse().slice(0, 30).map((b) => <>{b.page}: {b.label} · {times(b.times)}</>)}
      />
    </>
  );
}

export default function TapsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeAndBack href="/settings">Back to Settings</HomeAndBack>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">How you use the app</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Which pages you open and which buttons you tap, never what you type. It&apos;s only kept here, to make the app quicker to use.
        </p>
      </div>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <LoadedTaps />
      </Suspense>
    </main>
  );
}
