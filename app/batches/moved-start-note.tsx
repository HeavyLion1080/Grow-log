import { formatDay } from "./format-day";

/** Says that a guessed start date moved back to make room for an earlier event. */
export function MovedStartNote({ movedTo }: { movedTo: Date }) {
  return (
    <p className="text-amber-700 dark:text-amber-500">
      The start date was only a guess, so it moved back to {formatDay(movedTo)} to fit. It&apos;s
      still tagged as estimated.
    </p>
  );
}
