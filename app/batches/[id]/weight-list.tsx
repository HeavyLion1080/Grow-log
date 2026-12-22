import { WEIGHED_AS_NAMES } from "@/db/weighed-as";
import { tagClass } from "../tag-class";
import { batchWeights, formatGrams, type Weight } from "../weights";

type Events = Parameters<typeof batchWeights>[0];

/** "452 g (15.9 oz) · 2 harvests · 226 g (7.97 oz) per plant", or what's missing. */
function weightText(weight: Weight, many: string): string {
  if (weight.weighed === 0) return "Not weighed";
  const parts = [formatGrams(weight.grams)];
  if (weight.events > 1) parts.push(`${weight.events} ${many} added up`);
  if (weight.weighed < weight.events) parts.push(`only ${weight.weighed} of the ${weight.events} ${many} weighed`);
  if (weight.perPlant !== undefined) parts.push(`${formatGrams(weight.perPlant)} per plant`);
  return parts.join(" · ");
}

/**
 * The batch's wet and dry weight, and how much of the wet weight was left once dry. Nothing
 * before it's harvested. `events` are the ones that count, with the history from before a split.
 */
export function WeightList({ events, startingPlantCount }: { events: Events; startingPlantCount: number }) {
  const { wet, dry, dryShare } = batchWeights(events, startingPlantCount);
  if (!wet && !dry) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Weights</h2>
      <dl className="flex flex-col gap-3">
        {wet && (
          <div>
            <dt className="font-medium">Wet weight</dt>
            <dd className="flex flex-wrap items-center gap-x-2 text-sm">
              {weightText(wet, "harvests")}
              {/* Explains a big drop from wet to dry weight. */}
              {wet.weighedAs.map((w) => (
                <span key={w} className={tagClass}>
                  {WEIGHED_AS_NAMES[w]}
                </span>
              ))}
            </dd>
          </div>
        )}
        {dry && (
          <div>
            <dt className="font-medium">Dry weight</dt>
            <dd className="text-sm">
              {weightText(dry, "dry dones")}
              {dryShare !== undefined && ` · ${dryShare}% of the wet weight`}
              {/* The share only means something next to how the wet weight was taken. */}
              {dryShare !== undefined &&
                wet?.weighedAs.length === 1 &&
                ` (${WEIGHED_AS_NAMES[wet.weighedAs[0]].toLowerCase()})`}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
