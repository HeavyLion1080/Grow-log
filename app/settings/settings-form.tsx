"use client";

import { startTransition } from "react";
import { useSaveAction } from "@/app/save-form";
import { ASPECT_NAMES, MAX_SCORE_WORDS, SCORE_ASPECTS, SCORE_STEPS, SCORE_WORDS } from "@/db/see-and-do";
import { WEIGHED_AS, WEIGHED_AS_NAMES } from "@/db/weighed-as";
import { NumberField } from "../rooms/moment-fields";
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

      <fieldset className="flex flex-col">
        <legend className="font-medium">Home opens</legend>
        {(["no", "yes"] as const).map((v) => (
          <label key={v} className="flex items-center gap-2">
            <input type="radio" name="homeByRoom" value={v} defaultChecked={settings.homeByRoom === (v === "yes")} />
            {v === "yes" ? "By room" : "By stage"}
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-col">
        <legend className="font-medium">Photos</legend>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="asksForPhotos" defaultChecked={settings.asksForPhotos} />
          Ask on Today for a photo each week of flower
        </label>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">A run&apos;s page then shows its batches next to each other, week by week.</p>
      </fieldset>

      <fieldset className="flex flex-col gap-1">
        <legend className="font-medium">Humidity in a jar</legend>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">A jar outside this says what to do about it. Most guides say 55 to 65%.</p>
        <div className="flex flex-wrap items-end gap-3">
          <NumberField name="jarLow" label="Lowest" unit="%" defaultValue={settings.jarLow} />
          <NumberField name="jarHigh" label="Highest" unit="%" defaultValue={settings.jarHigh} />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="font-medium">What a 1, a 5 and a 10 is</legend>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Your own words, shown wherever you rate a plant. Scores you gave before don&apos;t change. Empty a box to get the app&apos;s words back.
        </p>
        {SCORE_ASPECTS.map((a) => (
          <details key={a}>
            <summary className="cursor-pointer text-sm underline">{ASPECT_NAMES[a]}</summary>
            <div className="flex flex-col gap-2 py-2">
              {SCORE_WORDS[a].how && <p className="text-sm text-zinc-600 dark:text-zinc-400">{SCORE_WORDS[a].how}.</p>}
              {SCORE_STEPS.map((n) => (
                <label key={n} className="flex items-center gap-2">
                  <span className="w-6 text-right text-sm font-medium">{n}</span>
                  <input
                    name={`words-${a}-${n}`}
                    aria-label={`${ASPECT_NAMES[a]} ${n}`}
                    maxLength={MAX_SCORE_WORDS}
                    placeholder={SCORE_WORDS[a][n]}
                    defaultValue={settings.scoreWords[a]?.[n] ?? SCORE_WORDS[a][n]}
                    className="min-w-0 grow rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
                  />
                </label>
              ))}
            </div>
          </details>
        ))}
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
