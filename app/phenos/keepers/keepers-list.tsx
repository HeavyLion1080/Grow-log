"use client";

import { useState } from "react";
import type { CornerCounts } from "../../../db/corners";
import { RankList, type RankRow } from "../rank-list";

export function KeepersList({ rows, counts }: { rows: (RankRow & { isCandidate: boolean })[]; counts: CornerCounts }) {
  const [hasCandidates, setHasCandidates] = useState(false);
  const shown = rows.filter((r) => hasCandidates || !r.isCandidate);
  const candidates = rows.filter((r) => r.isCandidate).length;
  return (
    <>
      {candidates > 0 && (
        <label className="flex min-h-11 items-center gap-2 self-start">
          <input type="checkbox" checked={hasCandidates} onChange={(e) => setHasCandidates(e.target.checked)} />
          Candidates too ({candidates})
        </label>
      )}
      {shown.length === 0 ? (
        <p className="text-zinc-500">No keepers yet. Mark one on its pheno&apos;s page, under Strains.</p>
      ) : (
        <RankList rows={shown} counts={counts} />
      )}
    </>
  );
}
