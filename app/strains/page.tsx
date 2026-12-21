import { requirePageAccess } from "@/app/access/require-access";
import { databaseBadge } from "@/app/database-badge";
import { HomeLink } from "@/app/home-link";
import { Suspense } from "react";
import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { ORIGIN_LABELS } from "@/db/origins";
import { phenos, strains } from "@/db/schema";
import { TestDatabaseProvider } from "../batches/test-database";
import { AddPhenosForm } from "./add-phenos-form";
import { EditKeepers } from "./edit-keepers-form";
import { EditStrain } from "./edit-strain-form";
import { StrainForm } from "./strain-form";

async function StrainList() {
  await connection();
  await requirePageAccess();

  const [allStrains, allPhenos] = await Promise.all([
    db.select().from(strains).orderBy(asc(strains.name), asc(strains.breeder)),
    db.select().from(phenos).orderBy(asc(phenos.number)),
  ]);

  if (allStrains.length === 0) {
    return <p className="text-zinc-500">No strains yet.</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {allStrains.map((strain) => {
        const strainPhenos = allPhenos.filter((p) => p.strainId === strain.id);
        const nextNumber = Math.max(0, ...strainPhenos.map((p) => p.number)) + 1;
        return (
          <li key={strain.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
            <div className="flex items-baseline gap-2">
              <span className="font-medium">{strain.name}</span>
              <span className="text-sm text-zinc-500">{strain.breeder}</span>
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {strain.origin
                ? `From ${ORIGIN_LABELS[strain.origin].toLowerCase()}`
                : "Origin not set"}
              {strain.isAutoflower && " · Autoflower"}
            </p>
            {strain.cross && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{strain.cross}</p>
            )}
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {strainPhenos.length > 0
                ? strainPhenos.map((p) => `#${p.number}${p.isKeeper ? " (keeper)" : ""}`).join(", ")
                : "No phenos"}
            </p>
            <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
              <EditStrain strain={strain} />
            </TestDatabaseProvider>
            <EditKeepers
              strainId={strain.id}
              phenos={strainPhenos.map(({ id, number, isKeeper }) => ({ id, number, isKeeper }))}
            />
            <AddPhenosForm strainId={strain.id} nextNumber={nextNumber} />
          </li>
        );
      })}
    </ul>
  );
}

export default function StrainsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      <h1 className="text-2xl font-semibold">Strains</h1>
      <StrainForm />
      <Suspense fallback={<p className="text-zinc-500">Loading strains…</p>}>
        <StrainList />
      </Suspense>
    </main>
  );
}
