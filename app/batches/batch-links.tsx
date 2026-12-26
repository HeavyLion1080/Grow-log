import Link from "next/link";
import { tapLinkClass } from "../tap-size";

/** A batch's label, linked to its page. */
export function BatchLink({ id, label }: { id: string; label: string }) {
  return (
    <Link href={`/batches/${id}`} className={tapLinkClass}>
      {label}
    </Link>
  );
}

/** The batches a split made, with how many plants each got, e.g. "Mom (1), Flower half (9)". */
export function SplitParts({
  parts,
}: {
  parts: { id: string; label: string; startingPlantCount: number }[];
}) {
  return parts.map((b, i) => (
    <span key={b.id}>
      {i > 0 && ", "}
      <BatchLink id={b.id} label={b.label} /> ({b.startingPlantCount})
    </span>
  ));
}
