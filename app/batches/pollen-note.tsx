import Link from "next/link";
import type { PhenoSex } from "@/db/pheno-sex";
import { tapLinkClass } from "../tap-size";
import { pollenWord } from "./pollen";
import type { Herm } from "./sex-tags";

type Risk = { id: string; strainName: string; phenoNumber: number; label: string; sex: PhenoSex | null; herm?: Herm };

const amber = "text-amber-700 dark:text-amber-500";

/** On a room's pages: which ones they are. */
export function PollenNote({ risks }: { risks: Risk[] }) {
  if (risks.length === 0) return null;
  return (
    <div className={`flex flex-col ${amber}`}>
      <p>There are batches in flower in this room, and pollen from {risks.length === 1 ? "this one" : "these"} can seed them:</p>
      <ul>
        {risks.map((b) => (
          <li key={b.id}>
            <Link href={`/batches/${b.id}`} className={tapLinkClass}>
              {b.strainName} #{b.phenoNumber} {b.label}
            </Link>{" "}
            ({pollenWord(b.sex === "male" ? "male" : b.herm!)})
          </li>
        ))}
      </ul>
    </div>
  );
}
