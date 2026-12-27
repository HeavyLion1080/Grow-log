import { requirePageAccess } from "@/app/access/require-access";
import { HomeLink } from "@/app/home-link";
import { connection } from "next/server";
import { Suspense } from "react";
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
    </main>
  );
}
