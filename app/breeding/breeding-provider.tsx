"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { PollenUnit } from "../../db/breeding";

/** What the pollination form picks from (T118, T119). */
export type BreedingChoices = {
  /** The pheno of the batch it's logged on. */
  phenoId: string;
  sex: "male" | "female" | null;
  phenos: { id: string; name: string; sex: "male" | "female" | null }[];
  pollen: { id: string; name: string; at: Date; left: number; unit: PollenUnit; keptWhere: string | null }[];
};

const Breeding = createContext<BreedingChoices | undefined>(undefined);

/** For Log event on a batch's own page. Without it, the form doesn't offer pollinating. */
export function BreedingProvider({ value, children }: { value: BreedingChoices; children: ReactNode }) {
  return <Breeding value={value}>{children}</Breeding>;
}

export const useBreeding = () => useContext(Breeding);
