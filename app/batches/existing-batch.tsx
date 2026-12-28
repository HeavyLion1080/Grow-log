"use client";

import { useState } from "react";
import { BatchForm, type RoomOption, type StrainOption } from "./batch-form";
import type { MotherOption } from "./mothers";

/** An Add existing batch button that opens the form. Closing the form clears it. */
export function AddExistingBatch(props: { strains: StrainOption[]; rooms: RoomOption[]; mothers: MotherOption[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isAdded, setIsAdded] = useState(false);

  if (!isOpen) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => {
            setIsAdded(false);
            setIsOpen(true);
          }}
          className="self-start rounded bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Add existing batch
        </button>
        {isAdded && <p className="text-sm text-green-700">Batch added.</p>}
      </div>
    );
  }
  return (
    <BatchForm
      {...props}
      existing={{
        onClose: (added) => {
          setIsAdded(added);
          setIsOpen(false);
        },
      }}
    />
  );
}
