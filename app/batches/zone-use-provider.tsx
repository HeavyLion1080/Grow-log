"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { ZoneUse } from "./zone-use";

const Use = createContext<ZoneUse | undefined>(undefined);

/**
 * What's in each zone now (`zoneUse`, T217), for every zone picker under it. Sent once per page
 * instead of with every card's rooms. zone-use.test.ts fails if a page with a picker leaves it out.
 */
export function ZoneUseProvider({ value, children }: { value: ZoneUse; children: ReactNode }) {
  return <Use value={value}>{children}</Use>;
}

/** Undefined without a provider: the picker then only shows labels. */
export const useZoneUse = () => useContext(Use);
