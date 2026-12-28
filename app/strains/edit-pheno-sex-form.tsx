"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { PHENO_SEXES, SEX_NAMES, type PhenoSex } from "@/db/pheno-sex";
import { updatePhenoSex, type UpdatePhenoSexState } from "../batches/actions";
import { BatchNames } from "../batches/batch-names";
import { TestDatabaseNote } from "../batches/test-database";
import { deviceTimeZone, useToday } from "../batches/use-today";
import { bySexThenNumber, phenoAsShown, sexCounts } from "./pheno-sex";

type Pheno = { id: string; number: number; sex: PhenoSex | null; hasCurrentBatch: boolean; strainId: string; /** For a room: its strain and where it stands, e.g. "Table 1 · A3" (T229). */ strainName?: string; place?: string };
type Props = {
  /** A strain's phenos, only one on its batch's page, or a room's in the order they stand. */
  phenos: Pheno[];
  /** From Settings: marking one male also archives its batches. */
  archivesMales: boolean;
};

const initialState: UpdatePhenoSexState = {};

/** A button that opens a form to mark phenos male or female, many at once (T124). */
export function EditPhenoSex(props: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [done, setDone] = useState<string>();

  // The last one of a room was just marked: say so.
  if (props.phenos.length === 0) return done ? <p role="status" className="text-sm text-green-700">{done}</p> : null;
  if (!isOpen) {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setDone(undefined);
            setIsOpen(true);
          }}
          className="mt-2 mr-2 rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
        >
          Male or female
        </button>
        {done && (
          <p role="status" className="mt-1 w-full text-sm text-green-700">
            {done}
          </p>
        )}
      </>
    );
  }
  return (
    <EditPhenoSexForm
      {...props}
      onClose={(message) => {
        setDone(message);
        setIsOpen(false);
      }}
    />
  );
}

function EditPhenoSexForm({
  phenos,
  archivesMales,
  onClose,
}: Props & { onClose: (done?: string) => void }) {
  const [sex, setSex] = useState<PhenoSex | "unknown">();
  const isOne = phenos.length === 1;
  // By what each showed when it was ticked, so a pheno changed on another phone since is refused.
  const [ticked, setTicked] = useState<ReadonlyMap<string, string>>(
    () => new Map(isOne ? [[phenos[0].id, phenoAsShown(phenos[0])]] : []),
  );
  const [pickedDate, setPickedDate] = useState<string>();
  const [seenOn, setSeenOn] = useState<string>();
  const today = useToday();
  // The question is about what was sent: any change drops it.
  const [isQuestionOld, setIsQuestionOld] = useState(false);
  const [state, save, pending] = useSaveAction(
    async (_prev: UpdatePhenoSexState, formData: FormData) => {
      const result = await updatePhenoSex(formData);
      if (result.done) onClose(result.done);
      return result;
    },
    initialState,
  );
  const question = isQuestionOld ? undefined : state.question;
  /** Batches that stay archived, unticked in the question (T269). */
  const [staying, setStaying] = useState<ReadonlySet<string>>(new Set());
  const isRoom = phenos.some((p) => p.place);
  const listed = isRoom ? phenos : bySexThenNumber(phenos);
  const unknown = listed.filter((p) => !p.sex);
  const picked = phenos.filter((p) => ticked.has(p.id));
  // Changed since they were ticked. The save is refused until the grower has seen what they are now.
  const outdated = picked.filter((p) => ticked.get(p.id) !== phenoAsShown(p));
  // Only asked if it's saved: it's the day of the archive.
  // Nobody knows the day any more for a plant that's long gone, so it isn't guessed.
  const seenDay = seenOn ?? (picked.some((p) => p.hasCurrentBatch) ? today : "");
  const asksForDay =
    sex === "male" && archivesMales && picked.some((p) => p.sex !== "male" && p.hasCurrentBatch);

  function tick(changes: Pheno[], isTicked: boolean) {
    const next = new Map(ticked);
    for (const p of changes) {
      if (isTicked) next.set(p.id, phenoAsShown(p));
      else next.delete(p.id);
    }
    setTicked(next);
    setIsQuestionOld(true);
  }

  return (
    <form
      // Not action={save}: React clears the form after an action, even a failed one.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData();
        for (const id of new Set(picked.map((p) => p.strainId))) formData.append("strainId", id);
        formData.set("sex", sex ?? "");
        for (const p of picked) formData.append("pheno", ticked.get(p.id)!);
        if (asksForDay) formData.set("date", pickedDate ?? today);
        formData.set("seenOn", seenDay);
        formData.set("timeZone", deviceTimeZone());
        if (question) {
          formData.set("acceptedKey", state.key ?? "");
          for (const { id } of state.comingBack ?? []) if (staying.has(id)) formData.append("stay", id);
        }
        setIsQuestionOld(false);
        startTransition(() => save(formData));
      }}
      // Enter on a field would press "Yes, save" while it asks.
      onKeyDown={(e) => {
        if (e.key === "Enter" && question && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
      className="mt-3 flex w-full flex-col gap-3 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-800"
    >
      <fieldset className="flex flex-wrap gap-x-4">
        <legend className="font-medium">
          {isOne ? `Mark ${phenos[0].strainName ? `${phenos[0].strainName} ` : ""}#${phenos[0].number} as` : "Mark as"}
        </legend>
        {([...PHENO_SEXES, "unknown"] as const).map((s) => (
          <label key={s} className="flex items-center gap-2">
            <input
              type="radio"
              name="sex"
              value={s}
              required
              checked={sex === s}
              onChange={() => {
                setSex(s);
                setIsQuestionOld(true);
              }}
            />
            {s === "unknown" ? "Not known" : SEX_NAMES[s]}
          </label>
        ))}
      </fieldset>
      {isOne ? (
        <p className="text-zinc-600 dark:text-zinc-400">
          This goes for every batch of the pheno, since its clones are the same plant.
        </p>
      ) : (
        <fieldset className="flex flex-col gap-1">
          <legend className="font-medium">Which phenos? ({sexCounts(phenos)})</legend>
          <div className={isRoom ? "flex flex-col" : "flex max-h-72 flex-wrap gap-x-4 overflow-y-auto"}>
            {listed.map((p) => (
              <label key={p.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={ticked.has(p.id)}
                  onChange={(e) => tick([p], e.target.checked)}
                />
                <span>
                  {p.strainName} #{p.number}
                  {p.sex && ` (${p.sex})`}
                  {p.place && <span className="text-zinc-600 dark:text-zinc-400"> · {p.place}</span>}
                </span>
              </label>
            ))}
          </div>
          {unknown.length > 1 && unknown.some((p) => !ticked.has(p.id)) && (
            <button type="button" onClick={() => tick(unknown, true)} className="self-start underline">
              Tick all {unknown.length} not known
            </button>
          )}
        </fieldset>
      )}

      {sex && sex !== "unknown" && (
        <label className="flex flex-col gap-1">
          <span className="font-medium">Day you saw it (empty if you don&apos;t know)</span>
          <input
            type="date"
            max={today || undefined}
            value={seenDay}
            onChange={(e) => setSeenOn(e.target.value)}
            className="self-start rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
      )}
      {asksForDay && (
        <label className="flex flex-col gap-1">
          <span className="font-medium">Archive the plants on</span>
          <input
            type="date"
            required
            max={today || undefined}
            value={pickedDate ?? today}
            onChange={(e) => {
              setPickedDate(e.target.value);
              setIsQuestionOld(true);
            }}
            className="self-start rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
      )}
      {sex === "male" && !archivesMales && (
        <p className="text-zinc-600 dark:text-zinc-400">
          The plants stay on the list, since archiving males is off in Settings.
        </p>
      )}

      {question && !pending && (
        <p role="alert" className="text-amber-700 dark:text-amber-500">
          {question}
        </p>
      )}
      {question && !pending && state.comingBack && (
        <fieldset className="flex flex-col">
          <legend className="font-medium">Which ones come back? Untick any you threw out.</legend>
          {state.comingBack.map(({ id, name }) => (
            <label key={id} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={!staying.has(id)}
                onChange={() =>
                  setStaying((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(id)) next.add(id);
                    return next;
                  })
                }
              />
              <span className="wrap-anywhere">{name}</span>
            </label>
          ))}
        </fieldset>
      )}
      {state.error && !pending && (
        <div className="flex flex-col gap-1 text-red-600">
          <p>{state.error}</p>
          {state.blocked?.map((b) => (
            <p key={b.id}>
              <BatchNames batches={[b]} />: {b.reason}
            </p>
          ))}
        </div>
      )}
      {outdated.length > 0 && !pending && (
        <div role="alert" className="flex flex-col items-start gap-2 text-amber-700 dark:text-amber-500">
          <p>
            Changed since you ticked {outdated.length === 1 ? "it" : "them"}:{" "}
            {outdated.map((p) => `${p.strainName ?? ""} #${p.number} is now ${p.sex ?? "not known"}`).join(", ")}.
          </p>
          <button
            type="button"
            onClick={() => tick(outdated, true)}
            className="rounded border border-zinc-300 px-3 py-1 dark:border-zinc-700"
          >
            Mark {outdated.length === 1 ? "it" : "them"} anyway
          </button>
        </div>
      )}
      <TestDatabaseNote />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || picked.length === 0 || outdated.length > 0}
          className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Saving…" : question ? "Yes, save" : "Save"}
        </button>
        <button type="button" onClick={() => onClose()} disabled={pending} className="px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}
