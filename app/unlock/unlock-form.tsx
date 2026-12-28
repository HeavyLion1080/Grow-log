"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { unlock, type UnlockState } from "./actions";

const initialState: UnlockState = {};

/** One password field. Shown with a toggle, since it's often typed on a phone in the grow room. */
export function UnlockForm({ next }: { next: string }) {
  const [state, action, pending] = useSaveAction(async (prev: UnlockState, formData: FormData): Promise<UnlockState> => {
    try {
      return await unlock(prev, formData);
    } catch (err) {
      // Unlocking ends in a redirect, which comes as an error too.
      unstable_rethrow(err);
      // Caught here for words that fit unlocking. The page is from before an update, and an app on the home
      // screen has no reload button.
      if (unstable_isUnrecognizedActionError(err)) return { error: "The app was updated. Close it and open it again." };
      return { error: "Couldn't reach the app. Check the connection and try again." };
    }
  }, initialState);
  const [shown, setShown] = useState(false);

  return (
    <form
      // Also for a tap before the page is ready: without it the password would go in the link.
      action={action}
      // React clears the form after an action, even a failed one, but not after this.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="next" value={next} />
      {/* A username the password manager can save it under; never sent anywhere. */}
      <input
        type="text"
        name="username"
        value="Grow Log"
        autoComplete="username"
        readOnly
        tabIndex={-1}
        aria-hidden
        className="sr-only min-h-0"
      />
      <label className="flex flex-col gap-1">
        <span>Password</span>
        <div className="flex gap-2">
          <input
            type={shown ? "text" : "password"}
            name="password"
            required
            autoFocus
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="flex-1 rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-pressed={shown}
            className="rounded border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
          >
            {shown ? "Hide" : "Show"}
          </button>
        </div>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Checking…" : "Unlock"}
      </button>
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
