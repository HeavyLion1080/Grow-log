"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Tag } from "./tag-checks";

const Tags = createContext<Tag[]>([]);

/**
 * Every tag (T61), for the note forms under it. Any page with one needs it: tags-provider.test.ts
 * fails if one leaves it out.
 */
export function TagsProvider({ value, children }: { value: Tag[]; children: ReactNode }) {
  return <Tags value={value}>{children}</Tags>;
}

export const useTags = () => useContext(Tags);
