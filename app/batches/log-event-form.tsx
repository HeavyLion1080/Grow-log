"use client";

import { CrossInputs, PollenInputs } from "../breeding/breeding-inputs";
import { useBreeding } from "../breeding/breeding-provider";
import { ExtractInput } from "./extract-inputs";
import { isExtract, EXTRACTS, type Extract } from "./extracts";
import { TaggedQuestion } from "../plants/tagged-question";
import { SprayWarning } from "../programs/spray-views";
import { FLOWER_ASPECTS, RATING_ASPECTS } from "@/db/see-and-do";
import { startTransition, useEffect, useState, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSaveAction } from "@/app/save-form";
import { tapLinkClass } from "@/app/tap-size";
import { TagPicker } from "../notes/tag-picker";
import { logEvent, type LogEventState } from "./actions";
import type { Stage } from "./batch-status";
import { isDryWeight } from "./dry";
import { JarsInput } from "./jar-inputs";
import { DryWeightInput, JudgedInput } from "./dry-inputs";
import { formatHeight } from "./growth";
import { SeveralButton } from "./harvest-question";
import { HeightInput } from "./height-input";
import { ProblemInput, RatingInput, TrainingInput } from "./see-inputs";
import { SmokeInput } from "./smoke-inputs";
import { MAX_NOTES_LENGTH } from "./limits";
import { MovedStartNote } from "./moved-start-note";
import { useSeveralStart } from "./several-start";
import { SproutedToo, type Seed } from "./sprouted-too";
import { stepsFor, type Step } from "./stage-order";
import { TestDatabaseNote } from "./test-database";
import { deviceTimeZone, useToday } from "./use-today";
import { StartButton } from "./water-buttons";
import { canWater } from "./watering";
import { HarvestFor, WeightInput } from "./weight-input";
import { isWeightType } from "./weights";

const initialState: LogEventState = {};
const inputClass =
  "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const actionButtonClass =
  "min-h-12 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
const submitClass =
  "rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";

type Choice = Exclude<Step, "frozen"> | "sample_weight" | "trimmed" | "cured" | "smoke_review" | "jar" | Extract | "rating" | "problem" | "training" | "sprouted" | "first_pistils" | "height" | "loss" | "herm" | "mother_start" | "note" | "pollinated" | "reversed" | "pollen_collected";
const LABELS: Record<Choice, string> = {
  rooted: "Rooted",
  to_veg: "To veg",
  flipped: "Flip",
  flowering: "Started flowering",
  harvested: "Harvested",
  dry_done: "Dry done",
  archived: "Archive",
  sprouted: "Sprouted",
  first_pistils: "First pistils",
  height: "Height",
  loss: "Loss",
  herm: "Herm",
  mother_start: "Became a mother",
  rating: "Rate it",
  problem: "Pest or problem",
  training: "Training",
  note: "Note",
  sample_weight: "Weigh a sample",
  trimmed: "Trimmed weight",
  cured: "Weight after the cure",
  smoke_review: "Smoke review",
  jar: "Jars",
  washed: "Washed for hash",
  pressed: "Pressed into rosin",
  pollinated: "Pollinated",
  reversed: "Reversed for pollen",
  pollen_collected: "Pollen collected",
};

type BatchProps = {
  batchId: string;
  isClone: boolean;
  /** Tagged as a mother, so the day it became one can be logged (T63). */
  isMother: boolean;
  isAutoflower: boolean;
  plantCount: number;
  /** Grown from seed, with no sprout date yet (T50). */
  canSprout: boolean;
  /** Flipped, so its first pistils can be logged (T25b). */
  canShowPistils: boolean;
  /** In flower at some point, so it can be rated on its buds (FLOWER_ASPECTS). */
  hasFlowered: boolean;
  /** The batches of its seed pop with no sprout date yet, itself too. */
  popUnsprouted?: Seed[];
  stage?: Stage;
  /** Its room, if Harvest several would list another batch there (T187). */
  harvestRoomId?: string;
};

/** A Log event button that opens the choices, then a form for the one picked. */
export function LogEvent({
  batchId,
  isClone,
  isMother,
  isAutoflower,
  plantCount,
  canSprout,
  canShowPistils,
  hasFlowered,
  popUnsprouted,
  stage,
  harvestRoomId,
}: BatchProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>();
  const breeding = useBreeding();

  function close() {
    setIsOpen(false);
    setChoice(undefined);
  }

  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className={`mt-2 ${actionButtonClass}`}>
        Log event
      </button>
    );
  }

  if (choice) {
    return (
      <LogEventForm
        batchId={batchId}
        type={choice}
        plantCount={plantCount}
        popUnsprouted={popUnsprouted}
        isAutoflower={isAutoflower}
        hasFlowered={hasFlowered}
        harvestRoomId={harvestRoomId}
        onClose={close}
      />
    );
  }

  const choices: Choice[] = [
    // What's weighed after the harvest (T88, T81).
    ...(stage === "Drying" ? (["sample_weight"] as const) : []),
    ...(stage === "Drying" || stage === "Dried" ? (["trimmed"] as const) : []),
    ...(stage === "Dried" ? (["cured"] as const) : []),
    // During the dry too, for a quick-dried bud (T29).
    ...(stage === "Drying" || stage === "Dried" ? (["smoke_review"] as const) : []),
    // Past seedling it's only to fill in a missed date, so it goes last.
    ...(canSprout && stage === "Seedling" ? (["sprouted"] as const) : []),
    ...stepsFor(isAutoflower).filter((step): step is Exclude<Step, "frozen"> => (step !== "rooted" || isClone) && (step !== "dry_done" || stage !== "Frozen")),
    ...(canShowPistils ? (["first_pistils"] as const) : []),
    "training",
    "problem",
    "rating",
    "height",
    "loss",
    "herm",
    // Only on a batch's own page (T118, T119), since growers who don't breed never need them.
    ...(breeding && hasFlowered && breeding.sex !== "male" ? (["pollinated"] as const) : []),
    ...(breeding && breeding.sex !== "male" && (stage === "Veg" || stage === "Flower") ? (["reversed"] as const) : []),
    ...(breeding && hasFlowered ? (["pollen_collected"] as const) : []),
    ...(isMother ? (["mother_start"] as const) : []),
    "note",
    ...(canSprout && stage !== "Seedling" ? (["sprouted"] as const) : []),
  ];
  return (
    <div className="mt-3 flex w-full flex-wrap gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      {choices.map((c) => (
        <button key={c} type="button" onClick={() => setChoice(c)} className={actionButtonClass}>
          {LABELS[c]}
        </button>
      ))}
      {/* The same form as for a whole table (T117), so there's one to learn. */}
      {canWater({ stage, plantCount }) && (
        <StartButton batchIds={[batchId]} className={actionButtonClass}>
          Water or feed
        </StartButton>
      )}
      <button type="button" onClick={close} className="px-3 py-1 text-sm">
        Cancel
      </button>
    </div>
  );
}

/** The weights that still come in once a batch is archived (T81), for its own page. */
export function LogWeight({ batchId }: { batchId: string }) {
  const [choice, setChoice] = useState<Choice>();
  if (choice) return <LogEventForm batchId={batchId} type={choice} onClose={() => setChoice(undefined)} />;
  return (["trimmed", "cured"] as const).map((c) => (
    <button key={c} type="button" onClick={() => setChoice(c)} className={`mt-2 ${actionButtonClass}`}>
      {LABELS[c]}
    </button>
  ));
}

/** Pollen of a male that was archived already (T119), since marking one male archives it. */
export function CollectPollen({ batchId }: { batchId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) return <LogEventForm batchId={batchId} type="pollen_collected" onClose={() => setIsOpen(false)} />;
  return (
    <button type="button" onClick={() => setIsOpen(true)} className={`mt-2 ${actionButtonClass}`}>
      {LABELS.pollen_collected}
    </button>
  );
}

/** A button that opens the form for the day it became a mother (T63), for a batch's own page. */
export function MotherStart({ batchId }: { batchId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) return <LogEventForm batchId={batchId} type="mother_start" onClose={() => setIsOpen(false)} />;
  return (
    <button type="button" onClick={() => setIsOpen(true)} className={actionButtonClass}>
      Set the day
    </button>
  );
}

/** A button that opens the smoke review form right away (T29), for a batch's own page. */
export function AddSmokeReview({ batchId }: { batchId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) return <LogEventForm batchId={batchId} type="smoke_review" onClose={() => setIsOpen(false)} />;
  return (
    <button type="button" onClick={() => setIsOpen(true)} className={`self-start ${actionButtonClass}`}>
      Add smoke review
    </button>
  );
}

/** The forms of a wash and a press (T126), for a batch's own page. */
export function LogExtract({ batchId }: { batchId: string }) {
  const [type, setType] = useState<Extract>();
  if (type) return <LogEventForm batchId={batchId} type={type} onClose={() => setType(undefined)} />;
  return (
    <div className="flex flex-wrap gap-2">
      {EXTRACTS.map((t) => (
        <button key={t} type="button" onClick={() => setType(t)} className={actionButtonClass}>
          {t === "washed" ? "Log a wash" : "Log a press"}
        </button>
      ))}
    </div>
  );
}

/** A button that opens the jars form (T314), for a batch's own page. `names` are its jars. */
export function AddJar({ batchId, names }: { batchId: string; names: string[] }) {
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) return <LogEventForm batchId={batchId} type="jar" jarNames={names} onClose={() => setIsOpen(false)} />;
  return (
    <button type="button" onClick={() => setIsOpen(true)} className={`self-start ${actionButtonClass}`}>
      {names.length > 0 ? "Log jars" : "Add a jar"}
    </button>
  );
}

/** An Add note button that opens the note form right away, for a batch's own page. */
export function AddNote({ batchId, onSaved }: { batchId: string; onSaved?: () => void }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className={`mt-2 ${actionButtonClass}`}>
        Add note
      </button>
    );
  }
  return (
    <LogEventForm batchId={batchId} type="note" onClose={() => setIsOpen(false)} onSaved={onSaved} />
  );
}

/** What was seen on one plant of a batch (T113): saved on the batch, with which plant it was. */
export function LogOnPlant({ batchId, plantId, opensForm }: { batchId: string; plantId: string; /** From a scanned code, if the grower set that. */ opensForm: boolean }) {
  const [type, setType] = useState<"note" | "problem" | "herm">();
  // In an effect, so it also opens when the same plant is scanned again (T208), but never over a form with typing in it.
  useEffect(() => {
    if (!opensForm) return;
    startTransition(() => setType((open) => open ?? "note"));
    // Off the link, so a reload doesn't open it again.
    window.history.replaceState(null, "", window.location.pathname);
  }, [opensForm]);
  if (type) return <LogEventForm batchId={batchId} plantId={plantId} type={type} onClose={() => setType(undefined)} />;
  return (
    <div className="flex flex-wrap gap-2">
      {(["note", "problem", "herm"] as const).map((t) => (
        <button key={t} type="button" onClick={() => setType(t)} className={actionButtonClass}>
          {LABELS[t]}
        </button>
      ))}
    </div>
  );
}

function LogEventForm({
  batchId,
  plantId,
  type,
  plantCount,
  popUnsprouted = [],
  isAutoflower = false,
  hasFlowered = false,
  harvestRoomId,
  jarNames = [],
  onClose,
  onSaved,
}: {
  batchId: string;
  /** Set if it's about one plant only. */
  plantId?: string;
  type: Choice;
  /** Only needed for a loss. */
  plantCount?: number;
  /** Only needed for a sprout date. */
  popUnsprouted?: Seed[];
  /** Only needed for a height. */
  isAutoflower?: boolean;
  /** Only needed for a rating. */
  hasFlowered?: boolean;
  /** Only needed for a harvest. */
  harvestRoomId?: string;
  /** Only needed for jars. */
  jarNames?: string[];
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [pickedDate, setPickedDate] = useState<string>();
  const today = useToday();
  const startSeveral = useSeveralStart();
  const breeding = useBreeding();
  // A batch's own page asks by itself which plant is gone.
  const path = usePathname();
  const asksWhich = type === "loss" && !path.startsWith("/batches/");
  const otherSeeds = type === "sprouted" ? popUnsprouted.filter((s) => s.batchId !== batchId) : [];

  const [state, save, pending] = useSaveAction(
    async (_prev: LogEventState, formData: FormData) => {
      const result = await logEvent(formData);
      if (result.ok) onSaved?.();
      // Stay open if a later event still decides the stage, to say why it didn't change, or if
      // the start moved back, to say so.
      if (result.ok && !result.hasLaterStage && !result.startMovedTo && !asksWhich) onClose();
      return result;
    },
    initialState,
    (s) => s.ok === true,
  );

  // The question is about that height on that day, so changing either takes it away and Save comes back.
  const [isChangedSince, setIsChangedSince] = useState(false);
  const clash = pending || isChangedSince ? undefined : state.heightClash;

  /** `heightAnswer` answers the question about another height that day. */
  function send(form: HTMLFormElement, heightAnswer = "") {
    const formData = new FormData(form);
    formData.set("batchId", batchId);
    formData.set("type", type);
    if (plantId) formData.set("plantId", plantId);
    formData.set("timeZone", deviceTimeZone());
    // Sends back the warning that was on screen, so a different one still gets shown.
    formData.set("acceptedWarning", state.warning ?? "");
    formData.set("heightAnswer", heightAnswer);
    setIsChangedSince(false);
    startTransition(() => save(formData));
  }
  // Not submit buttons, so Enter in the height box never answers the question.
  const answer = (e: MouseEvent<HTMLButtonElement>, heightAnswer: string) => {
    const { form } = e.currentTarget;
    if (form?.reportValidity()) send(form, heightAnswer);
  };

  if (state.ok && (state.hasLaterStage || state.startMovedTo || asksWhich)) {
    return (
      <div className="mt-3 flex w-full flex-col gap-2 text-sm">
        <p className="text-green-700">
          {type === "note" ? "Note" : "Event"} saved.
          {state.hasLaterStage &&
            " The current stage didn't change because this batch has a later stage event."}
        </p>
        {state.startMovedTo && <MovedStartNote movedTo={state.startMovedTo} />}
        {asksWhich && (
          <p>
            <Link href={`/batches/${batchId}#plants`} className={tapLinkClass}>
              Say which plant it was
            </Link>{" "}
            if they have IDs.
          </p>
        )}
        <button type="button" onClick={onClose} className="self-start underline">
          Close
        </button>
      </div>
    );
  }

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        send(e.currentTarget);
      }}
      onChange={(e) => {
        const { name } = e.target as Partial<HTMLInputElement>;
        if (name === "height" || name === "date") setIsChangedSince(true);
      }}
      className="mt-3 flex w-full flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
    >
      <p className="font-medium">{LABELS[type]}</p>
      {type === "harvested" && harvestRoomId && (
        <SeveralButton
          label="Harvest several"
          weightName="weight"
          disabled={pending}
          onGo={(formData) => {
            onClose();
            startSeveral({
              kind: "harvest",
              batchIds: [batchId],
              roomId: harvestRoomId,
              day: pickedDate,
              notes: String(formData.get("notes") ?? ""),
            });
          }}
        />
      )}
      {type === "harvested" && <SprayWarning batchIds={[batchId]} day={pickedDate} />}
      {type === "harvested" && <TaggedQuestion batchIds={[batchId]} day={pickedDate} />}
      {type === "flowering" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Pick the day most of the plants showed their first pistils. That&apos;s flower day 1.
        </p>
      )}
      {type === "archived" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          This takes the batch off the list. You can bring it back from Archived batches or its page.
        </p>
      )}

      {type === "herm" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Male flowers or bananas on a female. The batch stays on the list.{" "}
          {!plantId && "If it's only one plant, log it on that plant's page, or say which in the notes. "}
          If you cull it, log a loss too.
        </p>
      )}

      {type === "pollinated" && breeding && <CrossInputs choices={breeding} />}
      {type === "pollen_collected" && <PollenInputs />}
      {type === "reversed" && (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            The day you started making a female grow pollen on purpose, e.g. with STS. She stays female, and this isn&apos;t a herm. Say what you used in the notes.
          </p>
          <fieldset className="flex flex-col text-sm">
            <legend className="font-medium">How much of the plant?</legend>
            {(["whole", "part"] as const).map((c) => (
              <label key={c} className="flex min-h-11 items-center gap-2">
                <input type="radio" name="covers" value={c} defaultChecked={c === "whole"} />
                {c === "whole" ? "The whole plant" : "Only some branches"}
              </label>
            ))}
            <p className="text-zinc-600 dark:text-zinc-400">A whole plant that makes pollen has no normal buds, so its weights and smoke reviews stay out of the pheno&apos;s averages.</p>
          </fieldset>
        </>
      )}

      {type === "mother_start" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          The day you started keeping it as a mother. It can be in the past.
        </p>
      )}
      {type === "sprouted" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          The day {plantCount === 1 ? "it" : "most of them"} came up. Day counts still go from when it
          was sown. For a seed that never came up, log a loss.
        </p>
      )}
      {type === "first_pistils" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          The day most of the plants showed new white hairs at the bud sites after the flip, not
          preflowers from before it. Flower day 1 stays the day of the flip.
        </p>
      )}
      {type === "height" && (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            For the whole batch, from the top of the medium to the tallest top, or to the average of the
            canopy. Pick one and keep to it. For the stretch ratio, log one at the{" "}
            {isAutoflower ? "start of flowering" : "flip"} and one when the stretch is over.
          </p>
          <HeightInput />
        </>
      )}

      {type === "rating" && (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            For the whole batch. Rate what you want and leave the rest.
          </p>
          {RATING_ASPECTS.filter((a) => hasFlowered || !FLOWER_ASPECTS.includes(a)).map((aspect) => (
            <RatingInput key={aspect} aspect={aspect} />
          ))}
        </>
      )}
      {type === "problem" && <ProblemInput />}
      {type === "training" && <TrainingInput />}

      {type === "loss" && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Plants lost ({plantCount} left)</span>
          <input
            name="lossCount"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={plantCount}
            step={1}
            className={`${inputClass} w-28`}
          />
        </label>
      )}

      {type === "harvested" && <HarvestFor />}
      {isWeightType(type) && <WeightInput type={type} />}
      {type === "dry_done" && <JudgedInput />}
      {isExtract(type) && <ExtractInput type={type} />}
      {isDryWeight(type) && <DryWeightInput type={type} />}
      {type === "smoke_review" && <SmokeInput />}
      {type === "jar" && <JarsInput names={jarNames} />}

      {type === "note" && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">What did you notice or do?</span>
          <textarea
            name="notes"
            rows={4}
            required
            maxLength={MAX_NOTES_LENGTH}
            className={inputClass}
          />
        </label>
      )}
      {type === "note" && <TagPicker />}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Date</span>
        <input
          name="date"
          type="date"
          required
          max={today || undefined}
          value={pickedDate ?? today}
          onChange={(e) => setPickedDate(e.target.value)}
          className={`${inputClass} self-start`}
        />
      </label>

      {otherSeeds.length > 0 && <SproutedToo seeds={otherSeeds} />}

      {type !== "note" && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">
            {type === "loss"
              ? "Reason (optional)"
              : type === "rating"
                ? "Notes (optional, saved with the first rating)"
                : "Notes (optional)"}
          </span>
          <textarea name="notes" rows={2} maxLength={MAX_NOTES_LENGTH} className={inputClass} />
        </label>
      )}

      {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}
      {state.warning && !pending && (
        <p className="text-sm text-amber-700 dark:text-amber-500">
          {state.warning} Check the {isDryWeight(type) ? "weight and date" : "date"}, or log it anyway.
        </p>
      )}

      {clash && (
        <div role="alert" className="flex flex-col gap-2 text-sm text-amber-700 dark:text-amber-500">
          <p>
            This batch already has a height of {formatHeight(clash.heightCm)} that day, which is far
            from this one. Was it wrong, or is this another batch? For another batch, cancel and log it
            there. If the new one is the typo, correct it above.
            {clash.isBeforeSplit && " It's from before the split, so fix it on the batch it was logged on."}
          </p>
          {!clash.isBeforeSplit && (
            <button
              type="button"
              onClick={(e) => answer(e, `replace:${clash.eventId}`)}
              className={`${submitClass} min-h-12 self-start`}
            >
              {formatHeight(clash.heightCm)} was wrong, replace it
            </button>
          )}
          <button
            type="button"
            onClick={(e) => answer(e, `keep:${clash.eventId}`)}
            className={`${actionButtonClass} self-start`}
          >
            Both are right, keep both
          </button>
        </div>
      )}

      <TestDatabaseNote />
      <div className="flex gap-2">
        {/* The question has its own buttons. */}
        {!clash && (
          <button type="submit" disabled={pending} className={submitClass}>
            {pending ? "Saving…" : state.warning ? "Log anyway" : "Save"}
          </button>
        )}
        <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}
