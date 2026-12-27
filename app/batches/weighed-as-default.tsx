"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_WEIGHED_AS, type WeighedAs } from "@/db/weighed-as";

const Default = createContext<WeighedAs>(DEFAULT_WEIGHED_AS);

/**
 * How the grower usually weighs (T80, from Settings), for every weighing form under it. Any page with
 * one needs it: weighed-as-default.test.ts fails if one leaves it out.
 */
export function WeighedAsProvider({ value, children }: { value: WeighedAs; children: ReactNode }) {
  return <Default value={value}>{children}</Default>;
}

export const useDefaultWeighedAs = () => useContext(Default);
