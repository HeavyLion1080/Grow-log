import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { ExportLinks } from "@/app/export/export-links";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { tapLinkClass } from "../tap-size";
import { loadSettings } from "./load-settings";
import { SettingsForm } from "./settings-form";

async function LoadedSettings() {
  await connection();
  await requirePageAccess();
  return <SettingsForm settings={await loadSettings()} />;
}

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <HomeLink />
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading settings…</p>}>
        <LoadedSettings />
      </Suspense>
      <section className="flex flex-col gap-1">
        <h2 className="font-medium">Set up step by step</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Add your rooms, strains and what&apos;s growing now, one step at a time.
        </p>
        <p>
          <Link href="/setup" className={tapLinkClass}>
            Set up step by step
          </Link>
        </p>
      </section>
      <section className="flex flex-col gap-1">
        <h2 className="font-medium">Import a sheet</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Fill in your rooms, strains and batches in Excel or Google Sheets and add them all at once.
          Only while the app has no strains or batches.
        </p>
        <p>
          <Link href="/import" className={tapLinkClass}>
            Import a sheet
          </Link>
        </p>
      </section>
      <section className="flex flex-col gap-1">
        <h2 className="font-medium">Download your records</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Files that open in Excel or Google Sheets, to read and keep. Mistakes you took back are in them,
          marked. Not in them: photos, hunts, recipes, reservoir fills, schedules, chores, targets, light
          changes and what&apos;s different about one plant. They can&apos;t be loaded back in, so they aren&apos;t a backup.
        </p>
        <ExportLinks />
      </section>
      <section className="flex flex-col gap-1">
        <h2 className="font-medium">Codes to scan</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Print a code for a table or a plant. Scanning it with your phone&apos;s camera opens it here.
        </p>
        <p>
          <Link href="/codes" className={tapLinkClass}>
            Codes to scan
          </Link>
        </p>
      </section>
      <section className="flex flex-col gap-1">
        <h2 className="font-medium">How you use the app</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          What you do most and how many taps it takes, to find what should be quicker to reach.
        </p>
        <p>
          <Link href="/taps" className={tapLinkClass}>
            See your most used paths
          </Link>
        </p>
      </section>
    </main>
  );
}
