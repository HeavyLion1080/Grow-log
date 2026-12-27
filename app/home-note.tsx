"use client";

import { useEffect, useState } from "react";
import { AddNote } from "./batches/log-event-form";

/** Add note on a batch's row on Home (T190), saying it was saved until the form is opened again. */
export function HomeNote({ batchId }: { batchId: string }) {
  const [isSaved, setIsSaved] = useState(false);
  // Next keeps the page when it's left, so it would still say so on the next visit.
  useEffect(() => () => setIsSaved(false), []);
  return (
    <div
      onClick={(e) => {
        if ((e.target as Element).closest("button")) setIsSaved(false);
      }}
    >
      <AddNote batchId={batchId} onSaved={() => setIsSaved(true)} />
      {/* Always there, so a screen reader hears the words arrive. */}
      <p role="status" className="text-sm text-green-700">
        {isSaved && "Note saved"}
      </p>
    </div>
  );
}
