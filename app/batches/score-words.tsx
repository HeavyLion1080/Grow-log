"use client";

import { createContext, useContext, type ReactNode } from "react";
import { SCORE_WORDS, type OwnScoreWords, withOwnWords } from "@/db/see-and-do";

const Words = createContext(SCORE_WORDS);

/** What a 1, a 5 and a 10 is for this grower (from Settings), for every score under it. */
export function ScoreWordsProvider({ own, children }: { own: OwnScoreWords; children: ReactNode }) {
  return <Words value={withOwnWords(own)}>{children}</Words>;
}

export const useScoreWords = () => useContext(Words);
