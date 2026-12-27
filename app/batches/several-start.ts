// Opening Move several or Harvest several with one batch ticked (T187): from its card on the Batches
// page, from the batch's own page, or after a harvest.
import { useRouter } from "next/navigation";
import { createContext, useContext } from "react";

/** What the form starts with: the ticked batches, and what was already filled in. */
export type SeveralStart = {
  batchIds: string[];
  /** Only if the grower picked one. */
  day?: string;
  notes?: string;
} & ({ kind: "move"; zoneId?: string } | { kind: "harvest"; roomId: string });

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
