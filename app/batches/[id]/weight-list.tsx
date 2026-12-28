import { perSquareFoot } from "../yield-space";
import { WEIGHED_AS_NAMES } from "@/db/weighed-as";
import { finishedWeights, judgedText } from "../dry";
import { tagClass } from "../tag-class";
import { batchWeights, formatGrams, type Weight } from "../weights";
import { SampleList } from "./sample-list";

type Events = (Parameters<typeof finishedWeights>[0][number] & { isEstimated: boolean })[];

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
 * The batch's wet and dry weight, and how much of the wet weight was left once dry, then its
 * trimmed and cured weights (T81) and samples (T88). Nothing before it's harvested. `events` are the ones that count, with the history from before a split.
 */
export function WeightList({ events, startingPlantCount, space }: { events: Events; startingPlantCount: number; /** Its share of the table, in square feet (T128). */ space?: number }) {
  const { wet, dry, frozen, dryShare } = batchWeights(events, startingPlantCount);
  if (!wet && !dry && !frozen) return null;
  const { trimmed, cured } = finishedWeights(events, startingPlantCount);
  const judged = [...new Set(events.flatMap((e) => judgedText(e) ?? []))];
  const perFoot = perSquareFoot([{ space, startingPlantCount, history: events }]);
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
        {frozen && (
          <div>
            <dt className="font-medium">Fresh frozen</dt>
            <dd className="flex flex-wrap items-center gap-x-2 text-sm">
              {weightText(frozen, "harvests")}
              {frozen.weighedAs.map((w) => (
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
            <dd className="flex flex-wrap items-center gap-x-2 text-sm">
              <span>
              {weightText(dry, "dry dones")}
              {dryShare !== undefined && ` · ${dryShare}% of the wet weight`}
              {/* The share only means something next to how the wet weight was taken. */}
              {dryShare !== undefined &&
                wet?.weighedAs.length === 1 &&
                ` (${WEIGHED_AS_NAMES[wet.weighedAs[0]].toLowerCase()})`}
              </span>
              {judged.map((j) => (
                <span key={j} className={tagClass}>
                  {j}
                </span>
              ))}
            </dd>
          </div>
        )}
        {trimmed && (
          <div>
            <dt className="font-medium">Trimmed flower</dt>
            <dd className="text-sm">
              {[
                `${formatGrams(trimmed.grams)}${trimmed.isDone ? "" : " so far, more to trim"}`,
                trimmed.sessions > 1 && `${trimmed.sessions} times added up`,
                trimmed.perPlant !== undefined && `${formatGrams(trimmed.perPlant)} per plant`,
                trimmed.ofDry !== undefined && `${trimmed.ofDry}% of the dry weight`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </dd>
            {(trimmed.trim || trimmed.larf) && (
              <dd className="text-sm">
                {[trimmed.trim && `Trim ${formatGrams(trimmed.trim)}`, trimmed.larf && `Larf ${formatGrams(trimmed.larf)}`]
                  .filter(Boolean)
                  .join(" · ")}
              </dd>
            )}
          </div>
        )}
        {cured && (
          <div>
            <dt className="font-medium">After the cure</dt>
            <dd className="text-sm">
              {formatGrams(cured.grams)}
              {cured.ofTrimmed !== undefined && ` · ${cured.ofTrimmed}% of the trimmed weight`}
            </dd>
          </div>
        )}
        {perFoot.length > 0 && (
          <div>
            <dt className="font-medium">For the {Math.round(space! * 10) / 10} square feet it took</dt>
            <dd className="flex flex-col text-sm">
              {perFoot.map((p) => (
                <span key={p.key}>
                  {p.name}: {p.text}
                </span>
              ))}
            </dd>
          </div>
        )}
        <SampleList
          events={events.map(({ type, occurredAt, isEstimated, weightGrams, detail }) => ({ type, occurredAt, isEstimated, weightGrams, detail }))}
        />
      </dl>
    </section>
  );
}
