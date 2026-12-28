import { ORIGIN_LABELS, ORIGINS, type Origin } from "@/db/origins";
import type { Strain } from "@/db/schema";
import { useState } from "react";
import { timeOf } from "./flower-time";
import { FlowerTimeInput } from "./flower-time-input";

const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

/**
 * The fields that adding and editing a strain have in common. Filled in if `strain` is set.
 * `onOriginChange` hears when Seed or Clone is picked (T180).
 */
export function StrainFields({
  strain,
  onOriginChange,
}: {
  strain?: Strain;
  onOriginChange?: (origin: Origin) => void;
}) {
  // A time for the other kind counts from something else, so the box starts over with the checkbox (T47).
  const [isAutoflower, setIsAutoflower] = useState(strain?.isAutoflower ?? false);
  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Strain name</span>
        <input
          name="name"
          required
          placeholder="Gelato 41"
          defaultValue={strain?.name}
          className={inputClass}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Breeder</span>
        <input
          name="breeder"
          required
          placeholder="Cookies"
          defaultValue={strain?.breeder}
          className={inputClass}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Cross (optional)</span>
        <input
          name="cross"
          placeholder="Sunset Sherbet x Thin Mint GSC"
          defaultValue={strain?.cross ?? undefined}
          className={inputClass}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Nicknames (optional)</span>
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          Other names you search by, with commas between them.
        </span>
        <input
          name="nicknames"
          placeholder="GG4, Glue"
          autoComplete="off"
          defaultValue={strain?.nicknames.join(", ")}
          className={inputClass}
        />
      </label>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Came from</legend>
        <div className="flex gap-4">
          {ORIGINS.map((o) => (
            <label key={o} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="origin"
                value={o}
                required
                defaultChecked={strain?.origin === o}
                onChange={() => onOriginChange?.(o)}
              />
              {ORIGIN_LABELS[o]}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isAutoflower"
          defaultChecked={strain?.isAutoflower}
          onChange={(e) => setIsAutoflower(e.target.checked)}
        />
        Autoflower (flowers by age, no flip to 12/12)
      </label>

      <FlowerTimeInput
        key={String(isAutoflower)}
        isAutoflower={isAutoflower}
        saved={strain && timeOf(strain, isAutoflower)}
      />
    </>
  );
}
