"use client";

import { useEffect, useState } from "react";
import { StartButton } from "@/app/batches/water-buttons";
import { useSeveralStart } from "@/app/batches/several-start";

const buttonClass =
  "min-h-11 rounded border border-zinc-300 px-3 py-1 text-left text-sm dark:border-zinc-700";

/**
 * The room's name and its three-dot menu (T188). Its choices open the Batches page's own forms
 * with everything here they're for ticked, so nothing is saved until the grower has seen the list.
 */
export function RoomMenu({
  roomId,
  name,
  isTable = false,
  isHidden,
  toHarvest,
  toWater,
  toLog,
  hasDryingRoom,
}: {
  roomId: string;
  name: string;
  /** One table instead of the room (T138): open at once, since it was scanned to do something. */
  isTable?: boolean;
  isHidden: boolean;
  /** The batches here that can be harvested now. */
  toHarvest: string[];
  /** The batches here that are growing (T117). */
  toWater: string[];
  /** Every batch here that's growing or drying (T293). */
  toLog: string[];
  hasDryingRoom: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const open = useSeveralStart();
  // Next keeps the page when it's left, so the menu would still be open on the way back.
  useEffect(() => () => setIsOpen(false), []);
  const where = isTable ? "on this table" : "in this room";
  const what = isTable ? "table" : "room";

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{name}</h1>
        {!isHidden && !isTable && (
          <button
            type="button"
            aria-label="Water, log on or harvest this room"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
            className="size-12 rounded border border-zinc-300 text-xl dark:border-zinc-700"
          >
            <span aria-hidden>⋮</span>
          </button>
        )}
      </div>
      {(isOpen || (isTable && !isHidden)) && (
        <div className="flex flex-col gap-2">
          {toWater.length > 0 && (
            <StartButton batchIds={toWater} className={buttonClass}>
              {`Log watering ${where}`}
            </StartButton>
          )}
          {toLog.length > 0 && (
            <StartButton kind="see" batchIds={toLog} className={buttonClass}>
              {`Log training, problem or rating ${where}`}
            </StartButton>
          )}
          {isTable && toLog.length > 0 && (
            <button type="button" onClick={() => open({ kind: "move", batchIds: toLog })} className={buttonClass}>
              Move what&apos;s on this table
            </button>
          )}
          {toHarvest.length === 0 ? (
            <p className="text-sm text-zinc-500">Nothing in flower here to harvest.</p>
          ) : (
            <>
              <button
                type="button"
                onClick={() => open({ kind: "harvest", batchIds: toHarvest, roomId, isWholeRoom: !isTable })}
                className={buttonClass}
              >
                Harvest {what}
              </button>
              {hasDryingRoom ? (
                <button
                  type="button"
                  onClick={() => open({ kind: "move", batchIds: toHarvest, isHarvest: true })}
                  className={buttonClass}
                >
                  Move and harvest {what}
                </button>
              ) : (
                <p className="text-sm text-zinc-500">
                  To move and harvest in one go, add a drying room on the Rooms page first.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
