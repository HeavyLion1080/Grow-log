import { batchCount } from "../batches/batch-count";
import { formatGrams } from "../batches/weights";
import { type ProfileBatch, yieldsOf } from "../phenos/pheno-profile";

/** What the run's batches weighed so far (T244). Only finished weights, trimmed and dry apart. */
export function RunYield({ batches }: { batches: Pick<ProfileBatch, "history" | "startingPlantCount">[] }) {
  const { trimmed, dry } = yieldsOf(batches);
  if (!trimmed && !dry) return null;
  const rows = [
    ["Trimmed flower", trimmed],
    ["Dry weight", dry],
  ] as const;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Yield</h2>
      <dl className="flex flex-col gap-3">
        {rows.map(
          ([name, sum]) =>
            sum && (
              <div key={name}>
                <dt className="font-medium">{name}</dt>
                <dd className="text-sm">
                  {formatGrams(Math.round(sum.grams * 10) / 10)} · {formatGrams(Math.round((sum.grams / sum.plants) * 10) / 10)} per plant
                  <span className="block text-zinc-500">
                    From {sum.batches} of {batchCount(batches.length)}
                    {sum.batches < batches.length && " so far"}
                  </span>
                </dd>
              </div>
            ),
        )}
      </dl>
    </section>
  );
}
