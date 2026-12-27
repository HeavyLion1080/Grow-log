"use client";

import { useState, type ComponentProps } from "react";
import { HarvestSeveral } from "./harvest-several-form";
import { MoveSeveral, type MoveStart } from "./move-several-form";
import { NoteSeveral } from "./note-several-form";

type Props = Omit<ComponentProps<typeof MoveSeveral>, "start"> & {
  showMove: boolean;
  showHarvest: boolean;
  showNote: boolean;
};

/**
 * Move several, Harvest several and Note several, side by side on the Batches page. After a harvest, its message
 * opens Move several with the harvested batches ticked, so they can go to a drying room.
 */
export function SeveralForms({ showMove, showHarvest, showNote, ...props }: Props) {
  const [moveStart, setMoveStart] = useState<MoveStart>();
  return (
    <>
      {showMove && <MoveSeveral {...props} start={moveStart} />}
      {showHarvest && (
        <HarvestSeveral
          {...props}
          onMoveThese={
            showMove
              ? (batchIds) => setMoveStart((prev) => ({ batchIds, n: (prev?.n ?? 0) + 1 }))
              : undefined
          }
        />
      )}
      {showNote && <NoteSeveral {...props} />}
    </>
  );
}
