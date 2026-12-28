import Link from "next/link";
import { tapLinkClass } from "../tap-size";
import { RANGES, type RangeName } from "./climate-chart";

const rangeName = (r: RangeName) => (r === "all" ? "All" : `${r} days`);

/** The days a room's (T188) or a reservoir's (T291) graph and list cover, picked in the page's link. */
export function RangeLinks({ path, range }: { path: string; range: RangeName }) {
  return (
    <nav aria-label="Days shown" className="flex flex-wrap gap-x-5">
      {RANGES.map((r) => (
        <Link
          key={r}
          href={`${path}?days=${r}`}
          replace
          scroll={false}
          aria-current={r === range ? "true" : undefined}
          className={`${tapLinkClass} ${r === range ? "font-semibold no-underline" : ""}`}
        >
          {rangeName(r)}
        </Link>
      ))}
    </nav>
  );
}

/** Said when nothing was measured in the picked days. */
export const noReadings = (range: RangeName) => (range === "all" ? "No readings yet." : `No readings in the last ${range} days.`);
