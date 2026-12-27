import { SEX_NAMES, type PhenoSex } from "@/db/pheno-sex";
import { tagClass } from "./tag-class";

/** Where a batch's herm was logged: on it, or on the batch it was split from. */
export type Herm = "own" | "before split";

/** The pheno's sex, and that the batch hermed, next to its stage (T124). */
export function SexTags({ sex, herm }: { sex: PhenoSex | null; herm?: Herm }) {
  return (
    <>
      {sex && <span className={tagClass}>{SEX_NAMES[sex]}</span>}
      {/* After a split every new batch has it, though maybe only one plant of them hermed. */}
      {herm && <span className={tagClass}>{herm === "own" ? "Herm" : "Herm before the split"}</span>}
    </>
  );
}
