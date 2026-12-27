import { Fragment } from "react";
import type { Part } from "./targets";

/** "above target", "below target", or "above and below target" for a range that was both. */
const offText = (off: Part["off"]) => `${off.toReversed().join(" and ")} target`;

/** What a room read, e.g. "84°F (above target) · 58% · VPD 1.6 kPa". Off a target it says so in words. */
export function ReadingParts({ parts }: { parts: Part[] }) {
  return parts.map(({ measure, text, off }, i) => (
    <Fragment key={measure}>
      {i > 0 && " · "}
      {measure === "vpd" && "VPD "}
      {measure === "dewPoint" && "dew point "}
      {text}
      {off.length > 0 && (
        <span className="font-medium text-amber-700 dark:text-amber-500"> ({offText(off)})</span>
      )}
    </Fragment>
  ));
}
