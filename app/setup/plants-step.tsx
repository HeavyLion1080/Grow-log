"use client";

import { useState, type ReactNode } from "react";
import { BatchForm, type RoomOption, type StrainOption } from "../batches/batch-form";
import { PopSeedsForm, type PopStrainOption } from "../batches/pop-seeds-form";
import type { Cut } from "../batches/same-day-cuts";
import type { MotherOption } from "../batches/mothers";
import type { Garden } from "./steps";

/**
 * Adds plants, again and again. Plants from seed go in with Pop seeds, also when they're already
 * growing: each one is its own pheno, and the pop's sown date can be fixed in one go. Clones and
 * mothers need a pheno to pick, so `phenoForms` adds numbers to a strain.
 */
export function PlantsStep({
  garden,
  popStrains,
  strains,
  rooms,
  cuts,
  mothers,
  phenoForms,
}: {
  garden: Garden;
  popStrains: PopStrainOption[];
  strains: StrainOption[];
  rooms: RoomOption[];
  cuts: Cut[];
  mothers: MotherOption[];
  phenoForms: ReactNode;
}) {
  const [from, setFrom] = useState<"seed" | "clone">();
  const isGrowing = garden === "existing";
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col">
        <legend className="font-medium">
          {isGrowing ? "Which plants do you want to add?" : "What are you starting with?"}
        </legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="from" checked={from === "seed"} onChange={() => setFrom("seed")} />
          {isGrowing ? "Plants I grew from seed" : "Seeds"}
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="from" checked={from === "clone"} onChange={() => setFrom("clone")} />
          {isGrowing ? "Clones, mothers, or a plant with a number I already use" : "Clones"}
        </label>
      </fieldset>

      {/* Hidden, not removed, so switching to look keeps what was typed. */}
      <div hidden={from !== "seed"} className="flex flex-col gap-2">
        {isGrowing && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            One strain, sown together, in one zone at a time. Every seed gets its own number, since
            each one is a different plant. Keeping one as a mother? Tick that later with Edit on its
            page.
          </p>
        )}
        <PopSeedsForm strains={popStrains} rooms={rooms} startsGrowing={isGrowing} />
      </div>
      <div hidden={from !== "clone"} className="flex flex-col gap-3">
        {strains.length > 0 ? (
          <BatchForm strains={strains} rooms={rooms} cuts={cuts} mothers={mothers} existing={isGrowing ? {} : undefined} />
        ) : (
          <p>None of your strains has a pheno number yet. Add the plant&apos;s number first:</p>
        )}
        {strains.length > 0 && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Is the strain or number not in the list? Add the number here first:
          </p>
        )}
        {phenoForms}
      </div>
    </div>
  );
}
