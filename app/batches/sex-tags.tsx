import { SEX_NAMES, type PhenoSex } from "@/db/pheno-sex";
import { tagClass } from "./tag-class";

/** Where a batch's herm was logged: on it, or on the batch it was split from. Or it was dealt with since (T295). */
export type Herm = "own" | "before split" | "dealt with";

/** Said before a batch is saved on a male (T227). Never a block: a breeder may keep males. */
export function MaleNote({ sex }: { sex?: PhenoSex | null }) {
  if (sex !== "male") return null;
  return (
    <p role="status" className="text-sm text-amber-700 dark:text-amber-500">
      This pheno is marked male. Male plants can pollinate the females around them.
    </p>
  );
}

/** The pheno's sex, and that the batch hermed, next to its stage (T124). */
export function SexTags({ sex, herm }: { sex: PhenoSex | null; herm?: Herm }) {
  return (
    <>
      {sex && <span className={tagClass}>{SEX_NAMES[sex]}</span>}
      {/* After a split every new batch has it, though maybe only one plant of them hermed. */}
      {herm && <span className={tagClass}>{{ own: "Herm", "before split": "Herm before the split", "dealt with": "Herm, dealt with" }[herm]}</span>}
    </>
  );
}
