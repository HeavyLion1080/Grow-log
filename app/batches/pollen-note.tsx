import Link from "next/link";
import type { PhenoSex } from "@/db/pheno-sex";
import { tapLinkClass } from "../tap-size";
import { pollenWord } from "./pollen";
import type { Herm } from "./sex-tags";

type Risk = { id: string; strainName: string; phenoNumber: number; label: string; sex: PhenoSex | null; herm?: Herm };
type RoomRisks = { id: string; name: string; risks: Risk[] };

const amber = "text-amber-700 dark:text-amber-500";

/** On Home (T292): one line per room with a male or a herm among batches in flower (`pollenRisks`). */
export function PollenLines({ rooms }: { rooms: RoomRisks[] }) {
  return rooms.map(({ id, name, risks }) => {
    const males = risks.filter((b) => b.sex === "male").length;
    const herms = risks.length - males;
    const what = [
      males > 0 && `${males} male ${males === 1 ? "batch" : "batches"}`,
      herms > 0 && `${herms} hermed ${herms === 1 ? "batch" : "batches"}`,
    ].filter(Boolean);
    return (
      <p key={id}>
        <Link href={`/rooms/${id}/plants`} className={`${tapLinkClass} ${amber}`}>
          {what.join(" and ")} in {name}, with batches in flower
        </Link>
      </p>
    );
  });
}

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
