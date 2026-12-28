import Link from "next/link";
import { tapLinkClass } from "../tap-size";
import { spotName } from "./plants";
import type { PlantFinding, SpotFinding } from "./spot-or-plant";

const phenos = (n: number) => `${n} different pheno${n === 1 ? "" : "s"}`;

/** Something that keeps coming back in one zone (T115), with the numbers behind it. */
export function SpotNote({ finding: { what, phenoIds, of, elsewhere, spot }, zone, nameOf }: { finding: SpotFinding; zone: string; nameOf: (phenoId: string) => string }) {
  return (
    <div className="text-sm">
      <p>
        <span className="font-medium">Maybe the spot: {what}</span> on {phenos(phenoIds.length)} in {zone}
        {spot ? `, at least 3 of them in the ${spotName(spot)}` : ""}. {of} {of === 1 ? "pheno has" : "phenos have"} stood there
        {elsewhere.of > 0 ? `, and in rooms like it ${elsewhere.had} of ${elsewhere.of} had it in other zones` : ""}. Check the light, heat and air there.
      </p>
      <p className="flex flex-wrap gap-x-3">
        {phenoIds.map((id) => (
          <Link key={id} href={`/phenos/${id}`} className={tapLinkClass}>
            {nameOf(id)}
          </Link>
        ))}
      </p>
    </div>
  );
}

/** Something one pheno keeps getting, wherever it stands (T115). */
export function PlantNote({ finding: { what, zones, of } }: { finding: PlantFinding }) {
  return (
    <p className="text-sm">
      <span className="font-medium">Maybe the plant: {what}</span> in {zones} of the {of} zones it stood in, in rooms like those.
    </p>
  );
}
