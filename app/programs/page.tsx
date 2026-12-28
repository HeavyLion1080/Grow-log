import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAccess } from "@/app/access/require-access";
import { HomeAndBack } from "@/app/home-link";
import { ReloadOnReturn } from "@/app/reload-on-return";
import { HideButton } from "@/app/rooms/hide-button";
import { tapLinkClass } from "@/app/tap-size";
import { loadRecipes } from "../recipes/recipe-data";
import { loadPrograms } from "./program-data";
import { AddProgram, ProgramCard } from "./program-forms";

async function ProgramList() {
  await connection();
  await requirePageAccess();
  const [all, recipes] = await Promise.all([loadPrograms(), loadRecipes()]);
  const shown = all.filter((p) => !p.isHidden);
  const hidden = all.filter((p) => p.isHidden);
  return (
    <>
      <AddProgram recipes={recipes} />
      {shown.length === 0 && <p className="text-zinc-500">No programs yet.</p>}
      <ul className="flex flex-col gap-3">
        {shown.map((p) => (
          <ProgramCard key={p.id} program={p} recipes={recipes} />
        ))}
      </ul>
      {hidden.length > 0 && (
        <details>
          <summary className="text-sm text-zinc-600 dark:text-zinc-400">
            {hidden.length} hidden {hidden.length === 1 ? "program" : "programs"}
          </summary>
          <ul className="flex flex-col gap-2 pb-2">
            {hidden.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm">{p.name}</span>
                <HideButton kind="program" id={p.id} name={p.name} isHidden />
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export default function ProgramsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <HomeAndBack href="/today">Today</HomeAndBack>
      <ReloadOnReturn />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Feeding and IPM</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          A program is a rotation, like two feeds and then plain water. Put it on a table from its room&apos;s Plants page, and Today says what to mix and when.
        </p>
        <Link href="/recipes" className={`${tapLinkClass} self-start text-sm`}>
          Recipes
        </Link>
      </div>
      <Suspense fallback={<p className="text-zinc-500">Loading programs…</p>}>
        <ProgramList />
      </Suspense>
    </main>
  );
}
