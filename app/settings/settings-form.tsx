"use client";

import { startTransition } from "react";
import { useSaveAction } from "@/app/save-form";
import { WEIGHED_AS, WEIGHED_AS_NAMES } from "@/db/weighed-as";
import { updateSettings, type UpdateSettingsState } from "./actions";
import { settingsValues, type Settings } from "./settings";

const initialState: UpdateSettingsState = {};

/** Drawn anew when the saved settings change, so it never shows or sends old ones. */
export function SettingsForm({ settings }: { settings: Settings }) {
  const [state, save, pending] = useSaveAction(
    async (_prev: UpdateSettingsState, formData: FormData) => updateSettings(formData),
    initialState,
  );
  return (
    <form
      key={settingsValues(settings)}
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set("opened", settingsValues(settings));
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-6"
    >
      <fieldset className="flex flex-col">
        <legend className="font-medium">How do you usually weigh at harvest?</legend>
        <p className="mb-1 text-sm text-zinc-600 dark:text-zinc-400">
          Every weighing form starts on this. You can still change it each time.
        </p>
        {WEIGHED_AS.map((w) => (
          <label key={w} className="flex items-center gap-2">
            <input type="radio" name="weighedAs" value={w} defaultChecked={w === settings.weighedAs} />
            {WEIGHED_AS_NAMES[w]}
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-col">
        <legend className="font-medium">Males</legend>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="archivesMales" defaultChecked={settings.archivesMales} />
          Archive a plant when it&apos;s marked male
        </label>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          It asks first. Turn this off if you keep males for breeding: they stay on the list. Plants
          already marked don&apos;t change.
        </p>
      </fieldset>

      <fieldset className="flex flex-col">
        <legend className="font-medium">Scanning a plant</legend>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="scanOpensForm" defaultChecked={settings.scanOpensForm} />
          Open the note form right away
        </label>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Left off, scanning a plant&apos;s code opens its page, with buttons for a note, a problem and a herm at the top.
        </p>
      </fieldset>

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && !pending && <p className="text-sm text-green-700">Settings saved.</p>}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
