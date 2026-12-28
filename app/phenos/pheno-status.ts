import { type Decision, DECISIONS, DROP_REASONS, KEEP_REASONS, MAX_REASON } from "../../db/pheno-decisions";

// Keeper, candidate, dropped or undecided (T71, T72). Used in the browser and on the server.

/**
 * What a pheno is now. The keeper tick wins, since code from before T71 changes only that, so a
 * keeper it unmarked reads as undecided. `latest` is the pheno's last decision.
 */
export function phenoStatus(isKeeper: boolean, latest: Decision | undefined): Decision {
  if (isKeeper) return "keeper";
  return latest === "candidate" || latest === "dropped" ? latest : "undecided";
}

/** What was decided on a pheno so far (loadDecisions). */
export type Decided = { latest: Decision; wasKeeper: boolean };

/**
 * True for a pheno the grower let go of: dropped, or kept once and undecided now. A mother of it may
 * still stand in the veg room by mistake (T73). Not one that nobody ever decided on.
 */
export function isLetGo(status: Decision, decided: Decided | undefined): boolean {
  return status === "dropped" || (status === "undecided" && decided?.wasKeeper === true);
}

export function isDecision(value: unknown): value is Decision {
  return DECISIONS.some((d) => d === value);
}

/** The reasons to pick from for a decision. */
export const reasonsFor = (decision: Decision): readonly string[] =>
  decision === "dropped" ? DROP_REASONS : KEEP_REASONS;

/** The reason a form sent, or null. "hermed" typed by hand becomes the listed "Hermed". */
export function readReason(
  decision: Decision,
  picked: string,
  typed: string,
): { reason: string | null; error?: undefined } | { error: string } {
  const text = (picked === "else" ? typed : picked).trim().replace(/\s+/g, " ");
  if (text.length > MAX_REASON) return { error: `The reason can't be longer than ${MAX_REASON} characters.` };
  return { reason: reasonsFor(decision).find((r) => r.toLowerCase() === text.toLowerCase()) ?? (text || null) };
}

/**
 * What the ticks on the Strains page make of a pheno, or undefined if it stays what it was. Ticked as
 * both, it's a keeper. One that's no longer either becomes `unticked`, since an untick can also only
 * put a wrong tick right.
 */
export function tickedDecision(
  was: Decision,
  isKeeper: boolean,
  isCandidate: boolean,
  unticked: "dropped" | "undecided",
): Decision | undefined {
  const wasTicked = was === "keeper" || was === "candidate";
  const now = isKeeper ? "keeper" : isCandidate ? "candidate" : wasTicked ? unticked : was;
  return now === was ? undefined : now;
}

/** One pheno's change from the Strains page: what it was when the form opened, and what it becomes. */
export type DecisionChange = { id: string; was: Decision; now: Decision };

/** Reads them as the form sends them, "id:was:now", or says why not. */
export function readDecisionChanges(raw: string[]): DecisionChange[] | string {
  const changes: DecisionChange[] = [];
  for (const text of raw) {
    const [id = "", was, now] = text.toLowerCase().split(":");
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) || !isDecision(was) || !isDecision(now)) return "Unknown pheno.";
    if (changes.some((c) => c.id === id)) return "Each pheno can only be changed once.";
    changes.push({ id, was, now });
  }
  return changes;
}
