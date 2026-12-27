import { requirePageAccess } from "@/app/access/require-access";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { TestDatabaseProvider } from "../batches/test-database";
import { databaseBadge } from "../database-badge";
import { HomeLink } from "../home-link";
import { tapLinkClass } from "../tap-size";
import { takenMessage } from "./file-limits";
import { ImportForm } from "./import-form";
import { readTaken } from "./save-import";

async function LoadedImport() {
  await connection();
  await requirePageAccess();
  const taken = await readTaken(db);
  return (
    <>
      {!taken && (
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          <li>
            {/* A plain link: it's a file, not a page. */}
            <a href="/import/template" download="Grow Log sheet.xlsx" className={tapLinkClass}>
              Get the blank sheet
            </a>
            . It opens in Excel and Google Sheets.
          </li>
          <li>
            Fill in your rooms, your strains and what&apos;s growing now. The first tab says how. Drying
            plants can&apos;t go in: add them as Flower, then log their harvest here.
          </li>
          <li>Pick it below. You&apos;ll see everything before it&apos;s saved.</li>
        </ol>
      )}
      <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
        <ImportForm takenText={taken && takenMessage(taken)} />
      </TestDatabaseProvider>
    </>
  );
}

export default function ImportPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <HomeLink />
      <h1 className="text-2xl font-semibold">Import a sheet</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <LoadedImport />
      </Suspense>
    </main>
  );
}
