"use client";

import { useState } from "react";
import { BatchLink } from "./batch-links";
import { shortList } from "./short-list";

/** Batch names linked to their pages. A long list shows the first few "and 25 more". */
export function BatchNames({ batches }: { batches: { id: string; name: string }[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const { shown, hidden } = shortList(batches);

  return (
    <>
      {(isOpen ? batches : shown).map(({ id, name }, i) => (
        <span key={id}>
          {i > 0 && ", "}
          <BatchLink id={id} label={name} />
        </span>
      ))}
      {!isOpen && hidden.length > 0 && (
        <>
          {" "}
          <button type="button" onClick={() => setIsOpen(true)} className="underline">
            and {hidden.length} more
          </button>
        </>
      )}
    </>
  );
}
