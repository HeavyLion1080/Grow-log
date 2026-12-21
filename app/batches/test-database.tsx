"use client";

import { createContext, useContext, type ReactNode } from "react";

const IsTestDatabase = createContext(false);

/**
 * Around the forms of a page, so they can say they're on the test database (T13c15). Off by default.
 * `isOn` comes from databaseBadge, read on the server when the page opens.
 */
export function TestDatabaseProvider({ isOn, children }: { isOn: boolean; children: ReactNode }) {
  return <IsTestDatabase value={isOn}>{children}</IsTestDatabase>;
}

/** A short line above Save, since the strip at the top scrolls out of sight on a phone. */
export function TestDatabaseNote() {
  if (!useContext(IsTestDatabase)) return null;
  return <p className="text-xs text-amber-700 dark:text-amber-500">Test database</p>;
}
