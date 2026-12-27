// Opening Move several, Harvest several, Log watering or Log training with one batch ticked (T187): from its card on the Batches
// page, from the batch's own page, or after a harvest. A room's page ticks everything in flower (T188).
import { useRouter } from "next/navigation";
import { createContext, useContext } from "react";

/** What the form starts with: the ticked batches, and what was already filled in. */
export type SeveralStart = {
  batchIds: string[];
  /** Only if the grower picked one. */
  day?: string;
  notes?: string;
} & (
  | {
      kind: "move";
      zoneId?: string;
      /** From a room's "Move and harvest room" (T188): without a drying room it's only a move. */
      isHarvest?: boolean;
    }
  | {
      kind: "harvest";
      roomId: string;
      /** From a room's "Harvest room" (T188), so everything in flower there is ticked. */
      isWholeRoom?: boolean;
    }
  /** Log watering (T117). */
  | { kind: "water" }
  /** Log training, problem or rating (T293). */
  | { kind: "see" }
);

/** Kept for the one trip from a batch's page to the Batches page. A reload forgets it. */
let waiting: SeveralStart | undefined;

export function handOver(start: SeveralStart) {
  waiting = start;
}

/** What was handed over, once. */
export function takeStart(): SeveralStart | undefined {
  const start = waiting;
  waiting = undefined;
  return start;
}

/** Set on the Batches page, which opens the form where it is. */
export const SeveralStartContext = createContext<((start: SeveralStart) => void) | undefined>(undefined);

export function useSeveralStart() {
  const open = useContext(SeveralStartContext);
  const router = useRouter();
  return (start: SeveralStart) => {
    if (open) return open(start);
    handOver(start);
    router.push("/batches");
  };
}
