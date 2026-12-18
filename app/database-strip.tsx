import { connection } from "next/server";
import { BADGE_TEXT, databaseBadge, type DatabaseBadge } from "./database-badge";

const STYLE: Record<DatabaseBadge, string> = {
  dev: "bg-amber-400 text-black",
  unchecked: "bg-red-600 text-white",
  "not-dev": "bg-red-600 text-white",
};

/** The strip at the top of every page (T13c10). Read when the page is opened, never baked in at build time. */
export async function DatabaseStrip() {
  await connection();
  const badge = databaseBadge(process.env);
  if (!badge) return null;
  return (
    <div role="status" className={`${STYLE[badge]} px-4 py-1 text-center text-sm font-medium`}>
      {BADGE_TEXT[badge]}
    </div>
  );
}
