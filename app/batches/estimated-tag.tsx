/** Goes after any date or day count that's based on a guess. */
export function EstimatedTag() {
  return (
    <span className="ml-2 rounded-full border border-amber-600 px-2 text-xs text-amber-700 dark:text-amber-500">
      estimated
    </span>
  );
}
