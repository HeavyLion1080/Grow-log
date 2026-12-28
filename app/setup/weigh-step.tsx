"use client";

import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { useSaveAction } from "@/app/save-form";
import { WEIGHED_AS, WEIGHED_AS_NAMES } from "@/db/weighed-as";
import { updateSettings, type UpdateSettingsState } from "../settings/actions";
import { settingsValues, type Settings, wordBoxes } from "../settings/settings";

/** Only the way of weighing (T80), saved with the Settings page's own action. */
export function WeighStep({ settings, nextHref }: { settings: Settings; nextHref: string }) {
  const router = useRouter();
  const [state, save, pending] = useSaveAction(
    async (_prev: UpdateSettingsState, formData: FormData) => {
      const result = await updateSettings(formData);
      if (result.ok) router.push(nextHref);
      return result;
    },
    {},
  );
  return (
    <form
      key={settingsValues(settings)}
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        // The action saves every setting, so the ones not asked here go along as they are.
        if (settings.archivesMales) formData.set("archivesMales", "on");
        if (settings.homeByRoom) formData.set("homeByRoom", "yes");
        formData.set("jarLow", String(settings.jarLow));
        formData.set("jarHigh", String(settings.jarHigh));
        if (settings.scanOpensForm) formData.set("scanOpensForm", "on");
        for (const [name, words] of wordBoxes(settings.scoreWords)) formData.set(name, words);
        formData.set("opened", settingsValues(settings));
        startTransition(() => save(formData));
      }}
      className="flex flex-col gap-4"
    >
      <fieldset className="flex flex-col">
        <legend className="font-medium">How will you usually weigh at harvest?</legend>
        <p className="mb-1 text-sm text-zinc-600 dark:text-zinc-400">
          Every weighing form starts on this. Not sure? Leave it: you can change it in Settings.
        </p>
        {WEIGHED_AS.map((w) => (
          <label key={w} className="flex items-center gap-2">
            <input type="radio" name="weighedAs" value={w} defaultChecked={w === settings.weighedAs} />
            {WEIGHED_AS_NAMES[w]}
          </label>
        ))}
      </fieldset>
      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Saving…" : "Save and go on"}
      </button>
    </form>
  );
}
