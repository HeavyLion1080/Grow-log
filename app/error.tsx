"use client";

import { useEffect, useTransition } from "react";
import { HomeLink } from "./home-link";

/**
 * A page that failed to load, e.g. when the database can't be reached (T39). Without this, Next's own
 * page has no way home, and an app on the home screen has no reload button.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const [pending, startTransition] = useTransition();
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      <div className="flex flex-col items-start gap-3">
        <h1 className="text-2xl font-semibold">This page couldn&apos;t load</h1>
        <p>Check the connection and try again. Everything saved before is still there.</p>
        <button
          type="button"
          disabled={pending}
          onClick={() => startTransition(retry)}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Trying…" : "Try again"}
        </button>
      </div>
    </main>
  );
}
