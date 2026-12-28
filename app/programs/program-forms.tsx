"use client";

import { useRef, useState } from "react";
import { KIND_NAMES, MAX_FLOWER_DAY, MAX_PROGRAM_NAME, MAX_STEP_DAYS, MAX_STEP_NAME, PROGRAM_KINDS, type ProgramKind } from "@/db/program-kinds";
import type { Recipe } from "../recipes/recipes";
import { HideButton } from "../rooms/hide-button";
import { inputClass } from "../rooms/table-fields";
import { Buttons, useSave } from "../save-form";
import { saveProgram } from "./program-actions";
import { AmountFields, amountState } from "../batches/water-fields";
import { amountOver } from "../batches/watering";
import { amountOfStep, daysText, flowerDaysText, MAX_STEPS, newestRecipe, type Program, stepValues, type StepValues } from "./programs";

const buttonClass = "self-start rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700";
const cardClass = "flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800";

export function AddProgram({ recipes }: { recipes: Recipe[] }) {
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) return <ProgramForm recipes={recipes} onClose={() => setIsOpen(false)} />;
  return (
    <button type="button" onClick={() => setIsOpen(true)} className={buttonClass}>
      Add program
    </button>
  );
}

/** One program with its steps, and its Edit, which can hide it. */
export function ProgramCard({ program, recipes }: { program: Program; recipes: Recipe[] }) {
  const [isEditing, setIsEditing] = useState(false);
  return (
    <li className={cardClass}>
      <div>
        <h2 className="font-medium wrap-anywhere">{program.name}</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{KIND_NAMES[program.kind]}</p>
      </div>
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
        {program.steps.map((s) => (
          <li key={s.id} className="wrap-anywhere">
            {s.name ?? newestRecipe(recipes, s.recipeId!)?.name}
            {flowerDaysText(s) && ` (${flowerDaysText(s)})`}
            {amountOfStep(s) && `, ${amountOver(amountOfStep(s)!, 1)}`}, next step {daysText(s.days)} later
          </li>
        ))}
      </ol>
      {isEditing ? (
        <>
          <ProgramForm program={program} recipes={recipes} onClose={() => setIsEditing(false)} />
          <HideButton kind="program" id={program.id} name={program.name} />
        </>
      ) : (
        <button type="button" onClick={() => setIsEditing(true)} aria-label={`Edit ${program.name}`} className={buttonClass}>
          Edit
        </button>
      )}
    </li>
  );
}

type Row = { key: number; step?: StepValues & { id: string } };
/** The step's pick when it's typed instead of a recipe. */
const TYPED = "";

function ProgramForm({ program, recipes, onClose }: { program?: Program; recipes: Recipe[]; onClose: () => void }) {
  const lastKey = useRef(100);
  const [rows, setRows] = useState<Row[]>(() => (program?.steps ?? [undefined, undefined]).map((step, key) => ({ key, step })));
  const [kind, setKind] = useState<ProgramKind>(program?.kind ?? "feeding");
  // As it was when the form opened, so a change from another device isn't overwritten.
  const [was] = useState(() => stepValues(program?.steps ?? []));
  // Kept until it saves. Something changed after an error gets a new ID, so it's never taken as saved.
  const [newId, setNewId] = useState(() => crypto.randomUUID());
  const { error, pending, submit } = useSave(saveProgram, onClose);
  const changed = () => {
    if (error) setNewId(crypto.randomUUID());
  };
  return (
    <form
      onChange={changed}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("id", program?.id ?? newId);
        if (program) data.set("isEdit", "on");
        data.set("was", was);
        submit(data);
      }}
      className={cardClass}
    >
      <fieldset className="flex flex-col">
        <legend className="text-sm font-medium">What is it for?</legend>
        {PROGRAM_KINDS.map((k) => (
          <label key={k} className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
            {KIND_NAMES[k]}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Program name</span>
        <input
          name="name"
          required
          maxLength={MAX_PROGRAM_NAME}
          autoComplete="off"
          placeholder={kind === "feeding" ? "Veg feed" : "Veg sprays"}
          defaultValue={program?.name}
          className={inputClass}
        />
      </label>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium">Steps, in order</legend>
        <p className="text-xs text-zinc-500">After the last step it starts again at the first one. A step for some days of flower only comes up on those days. After the last week you give, that week&apos;s steps go on until harvest.</p>
        {rows.map(({ key, step }, i) => (
          <StepRow
            key={key}
            n={i + 1}
            step={step}
            kind={kind}
            recipes={recipes}
            onRemove={
              rows.length > 1
                ? () => {
                    setRows(rows.filter((r) => r.key !== key));
                    changed();
                  }
                : undefined
            }
          />
        ))}
        {rows.length < MAX_STEPS && (
          <button type="button" onClick={() => setRows([...rows, { key: ++lastKey.current }])} className={buttonClass}>
            Add step
          </button>
        )}
      </fieldset>
      <Buttons error={error} pending={pending} onClose={onClose} />
    </form>
  );
}

function StepRow({ n, step, kind, recipes, onRemove }: { n: number; step?: StepValues & { id: string }; kind: ProgramKind; recipes: Recipe[]; onRemove?: () => void }) {
  const [recipeId, setRecipeId] = useState(step?.recipeId ? (newestRecipe(recipes, step.recipeId)?.id ?? TYPED) : TYPED);
  const [when, setWhen] = useState(step?.toDay == null ? "any" : step.toDay === 0 ? "veg" : "flower");
  const [amount, setAmount] = useState(() => amountState(step && amountOfStep(step)));
  return (
    <div className="flex flex-col gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
      <input type="hidden" name="stepId" value={step?.id ?? ""} />
      <label className="flex flex-col gap-1 text-sm">
        Step {n}
        <select name="recipeId" value={recipeId} onChange={(e) => setRecipeId(e.target.value)} className={inputClass}>
          <option value={TYPED}>Not a recipe, I&apos;ll type it</option>
          {recipes
            .filter((r) => !r.isHidden || r.id === recipeId)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.isHidden && " (hidden)"}
              </option>
            ))}
        </select>
      </label>
      {/* Always sent, so the steps' rows stay lined up. */}
      <input
        name="stepName"
        type={recipeId === TYPED ? "text" : "hidden"}
        aria-label={`Step ${n}, typed`}
        autoComplete="off"
        maxLength={MAX_STEP_NAME}
        placeholder={kind === "feeding" ? "Plain water" : "Release ladybugs"}
        defaultValue={step?.name ?? ""}
        className={inputClass}
      />
      <details open={!!step && (step.toDay != null || step.amount != null)}>
        <summary className="text-sm">Which part of the grow, and how much (optional)</summary>
        <div className="flex flex-col gap-3 pt-1">
          <label className="flex flex-col gap-1 text-sm">
            When
            <select name="when" value={when} onChange={(e) => setWhen(e.target.value)} className={inputClass}>
              <option value="any">Any time</option>
              <option value="veg">Before flower</option>
              <option value="flower">On some days of flower</option>
            </select>
          </label>
          <div className={when === "flower" ? "flex flex-wrap gap-2" : "hidden"}>
            {(["fromDay", "toDay"] as const).map((name) => (
              <label key={name} className="flex flex-col gap-1 text-sm">
                {name === "fromDay" ? "From flower day" : "To flower day"}
                <input name={name} inputMode="numeric" autoComplete="off" maxLength={String(MAX_FLOWER_DAY).length} defaultValue={step?.[name] || ""} className={`${inputClass} w-24`} />
              </label>
            ))}
          </div>
          <AmountFields value={amount} onChange={setAmount} label="How much, if not the table's own amount" />
        </div>
      </details>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          Days until the next step
          <input name="days" inputMode="numeric" autoComplete="off" defaultValue={step?.days ?? 3} className={`${inputClass} w-24`} max={MAX_STEP_DAYS} />
        </label>
        {onRemove && (
          <button type="button" aria-label={`Remove step ${n}`} onClick={onRemove} className="px-3 text-sm text-red-600">
            Remove
          </button>
        )}
      </div>
    </div>
  );
}
