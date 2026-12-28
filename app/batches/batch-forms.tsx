"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BatchForm, type RoomOption, type StrainOption } from "./batch-form";
import { FORM_NAMES, linkedForm, menuItems, type FormKind } from "./batch-menu";
import type { FilterBatch, PhenoRef } from "./batch-view";
import type { RowBatch } from "./batch-checklist";
import type { HuntOption } from "../hunts/hunt-pick";
import { withoutParam } from "./form-start";
import { harvestCheck } from "./harvest";
import { HarvestSeveralForm } from "./harvest-several-form";
import { MoveSeveralForm } from "./move-several-form";
import type { MotherOption } from "./mothers";
import { NoteSeveralForm, SeeSeveralForm, WaterSeveralForm } from "./note-several-form";
import { PopSeedsForm, type PopStrainOption } from "./pop-seeds-form";
import type { Cut } from "./same-day-cuts";
import type { Recipe } from "../recipes/recipes";
import { canWater, type sameAgain } from "./watering";
import { SeveralStartContext, takeStart, type SeveralStart } from "./several-start";

type Props = {
  popStrains: PopStrainOption[];
  strains: StrainOption[];
  hasPheno: boolean;
  /** The rooms plants can be added to. */
  addRooms: RoomOption[];
  cuts: Cut[];
  mothers: MotherOption[];
  hunts: HuntOption[];
  /** Every current batch, for the forms that work on several. */
  batches: (FilterBatch & RowBatch & Parameters<typeof sameAgain>[0][number])[];
  /** The archived and split batches, for useListFilter. */
  others: PhenoRef[];
  rooms: RoomOption[];
  /** For Log watering (T117), hidden ones too. */
  recipes: Recipe[];
  /** What's needed before a batch can be added. */
  needs?: ReactNode;
  isEmpty: boolean;
  /** The list. */
  children: ReactNode;
};

/** An open form. A new `n` starts it over. */
type Slot = {
  n: number;
  /** What a link asked to fill in. */
  asked?: { n: number; strainId: string; phenoId?: string };
  start?: SeveralStart;
};

const buttonClass =
  "rounded border border-zinc-300 px-3 py-1 text-left text-sm dark:border-zinc-700";

/**
 * The heading of the Batches page, its menu, and the forms the menu opens (T185). One form shows at
 * a time. An opened one stays, hidden, until it's cancelled or saved, so nothing typed is lost.
 */
export function BatchForms({
  popStrains,
  strains,
  hasPheno,
  addRooms,
  cuts,
  mothers,
  hunts,
  batches,
  others,
  rooms,
  recipes,
  needs,
  isEmpty,
  children,
}: Props) {
  const [slots, setSlots] = useState<Partial<Record<FormKind, Slot>>>({});
  const [shown, setShown] = useState<FormKind>();
  /** Set while the menu is open: what to say about the forms that were left, as it was opened. */
  const [menu, setMenu] = useState<Partial<Record<FormKind, string>>>();
  const [message, setMessage] = useState<string>();
  /** A start that would drop what's typed in its form, so the grower is asked first. */
  const [question, setQuestion] = useState<SeveralStart>();

  const count = useRef(0);
  const typed = useRef(new Set<FormKind>());
  const wrappers = useRef<Partial<Record<FormKind, HTMLDivElement>>>({});
  const menuButton = useRef<HTMLButtonElement>(null);
  const questionBox = useRef<HTMLDivElement>(null);
  /** What to go to once it's drawn. */
  const wanted = useRef<FormKind | "menu" | "question">(undefined);
  /** How far down the page was when a batch's card opened a form, to go back there. */
  const cameFrom = useRef<number>(undefined);

  // A saved form shows its message instead of a form.
  const isSaved = useCallback((kind: FormKind) => {
    const el = wrappers.current[kind];
    return el !== undefined && !el.querySelector("form");
  }, []);
  const isUnfinished = useCallback(
    (kind: FormKind) => typed.current.has(kind) && !!wrappers.current[kind]?.querySelector("form"),
    [],
  );

  const open = useCallback(
    (kind: FormKind, more: Omit<Slot, "n"> = {}, isFresh = false) => {
      const isHidden = (k: FormKind) => wrappers.current[k]?.hidden ?? false;
      // A save that ended behind another form still has something to say, so it's shown once. One
      // that was on screen has been read.
      const read = (Object.keys(wrappers.current) as FormKind[]).filter((k) => k !== kind && isSaved(k) && !isHidden(k));
      if (read.length > 0) setSlots((prev) => ({ ...prev, ...Object.fromEntries(read.map((k) => [k, undefined])) }));
      if (isFresh || !wrappers.current[kind] || (isSaved(kind) && !isHidden(kind))) {
        typed.current.delete(kind);
        const n = ++count.current;
        setSlots((prev) => ({ ...prev, [kind]: { ...more, n } }));
      } else if (more.asked) {
        setSlots((prev) => ({ ...prev, [kind]: { ...prev[kind]!, asked: more.asked } }));
      }
      setShown(kind);
      setMenu(undefined);
      setMessage(undefined);
      setQuestion(undefined);
      wanted.current = kind;
    },
    [isSaved],
  );

  const begin = useCallback(
    (start: SeveralStart, isStartOver = false) => {
      if (!isStartOver && isUnfinished(start.kind)) {
        setShown(start.kind);
        setMenu(undefined);
        setQuestion(start);
        wanted.current = "question";
        return;
      }
      open(start.kind, { start }, true);
      cameFrom.current = window.scrollY;
      // It holds what was filled in, so it isn't closed like an untouched form.
      typed.current.add(start.kind);
    },
    [isUnfinished, open],
  );

  function close(kind: FormKind, done?: string) {
    // One that was left unfinished comes back, so it's never out of sight.
    const next = (Object.keys(wrappers.current) as FormKind[]).find((k) => k !== kind && isUnfinished(k));
    // A save can finish after another form was picked, which then stays as it is.
    if (wrappers.current[kind]?.hidden === false) wanted.current = next ?? "menu";
    typed.current.delete(kind);
    setSlots((prev) => ({ ...prev, [kind]: undefined }));
    setShown((prev) => (prev === kind ? next : prev));
    setQuestion((prev) => (prev?.kind === kind ? undefined : prev));
    setMessage(done);
  }

  // Next keeps a page that was left, with its state, and runs effects again when it's shown. So on
  // every visit: the menu closes, and so does a form nobody typed in.
  useLayoutEffect(() => {
    const untouched = (Object.keys(wrappers.current) as FormKind[]).flatMap((kind) => {
      const el = wrappers.current[kind];
      return el?.querySelector("form") && !typed.current.has(kind) ? [[kind, el.dataset.n] as const] : [];
    });
    queueMicrotask(() => {
      setMenu(undefined);
      setSlots((prev) => {
        const next = { ...prev };
        // Not one that was opened again since.
        for (const [kind, n] of untouched) if (String(next[kind]?.n) === n) delete next[kind];
        return next;
      });
    });
    // As the page is left, so a save that ends after that can still say so.
    return () => setMessage(undefined);
  }, []);

  // What a link or a batch's page asked for, on every visit, and again when the strains change: the
  // kept page can still have the list from before the strain was added.
  const hasRoom = addRooms.length > 0;
  useEffect(() => {
    queueMicrotask(() => {
      const start = takeStart();
      if (start) begin(start);
      const link = linkedForm(
        location.search,
        hasRoom ? popStrains : [],
        hasRoom && hasPheno ? strains : [],
      );
      if (!link) return;
      // Read once: off the link, so Back to Batches or a reload doesn't open it again.
      window.history.replaceState(null, "", `${location.pathname}${withoutParam(location.search, link.param)}`);
      const { kind, strainId } = link;
      const phenoId = link.kind === "add" ? link.phenoId : undefined;
      open(kind, { asked: { n: ++count.current, strainId, phenoId } }, !isUnfinished(kind));
    });
  }, [popStrains, strains, hasPheno, hasRoom, begin, open, isUnfinished]);

  useEffect(() => {
    const target = wanted.current;
    if (!target) return;
    if (target === "menu") {
      menuButton.current?.focus({ preventScroll: cameFrom.current !== undefined });
      // Back at the card it came from.
      if (cameFrom.current !== undefined) window.scrollTo(0, cameFrom.current);
      cameFrom.current = undefined;
    }
    else {
      const el = target === "question" ? questionBox.current : wrappers.current[target];
      if (!el) return;
      el.scrollIntoView({ block: "start" });
      // The heading, not a box, so the keyboard stays down.
      (target === "question" ? el : el.querySelector("h2"))?.focus({ preventScroll: true });
    }
    wanted.current = undefined;
  });

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenu(undefined);
      menuButton.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menu]);

  const items = menuItems({
    hasStrain: popStrains.length > 0,
    hasPheno,
    hasRoom,
    currentCount: batches.length,
    harvestableCount: batches.filter((b) => harvestCheck(b) === "harvest").length,
    // Drying ones too: a watering from before the harvest can be logged late (T285).
    waterableCount: batches.filter((b) => canWater(b) || (b.stage === "Drying" && b.plantCount > 0)).length,
  });
  // An unfinished form stays in the menu, so it can be got back to.
  const listed = (Object.keys(FORM_NAMES) as FormKind[]).filter(
    (kind) => items.includes(kind) || menu?.[kind],
  );
  const isShowing = shown !== undefined && slots[shown] !== undefined;
  const several = { batches, others, rooms };

  function form(kind: FormKind, { asked, start }: Slot) {
    const onClose = () => close(kind);
    const onAdded = (isAdded: boolean) => close(kind, isAdded ? "Batch added." : undefined);
    switch (kind) {
      case "pop":
        return (
          <PopSeedsForm
            strains={popStrains}
            rooms={addRooms}
            asked={asked}
            hunts={hunts}
            onClose={(added) => close(kind, added)}
          />
        );
      case "add":
      case "existing":
        return (
          <BatchForm
            strains={strains}
            rooms={addRooms}
            cuts={cuts}
            mothers={mothers}
            hunts={hunts}
            isExisting={kind === "existing"}
            asked={asked?.phenoId ? { ...asked, phenoId: asked.phenoId } : undefined}
            onClose={onAdded}
          />
        );
      case "move":
        return (
          <MoveSeveralForm
            {...several}
            start={start?.kind === "move" ? start : undefined}
            onClose={onClose}
          />
        );
      case "harvest":
        return (
          <HarvestSeveralForm
            {...several}
            start={start?.kind === "harvest" ? start : undefined}
            onMoveThese={
              batches.length >= 2 ? (batchIds) => begin({ kind: "move", batchIds }) : undefined
            }
            onClose={onClose}
          />
        );
      case "note":
        return <NoteSeveralForm {...several} onClose={onClose} />;
      case "see":
        return <SeeSeveralForm {...several} startIds={start?.kind === "see" ? start.batchIds : undefined} onClose={onClose} />;
      case "water":
        return (
          <WaterSeveralForm
            {...several}
            recipes={recipes}
            startIds={start?.kind === "water" ? start.batchIds : undefined}
            onClose={onClose}
          />
        );
    }
  }

  return (
    <SeveralStartContext value={begin}>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Batches</h1>
        {(items.length > 0 || Object.values(slots).some(Boolean)) && (
          <button
            ref={menuButton}
            type="button"
            aria-label="Add or change batches"
            aria-expanded={menu !== undefined}
            onClick={() =>
              setMenu(
                menu
                  ? undefined
                  : Object.fromEntries(
                      (Object.keys(wrappers.current) as FormKind[]).flatMap((kind) =>
                        isUnfinished(kind)
                          ? [[kind, "not finished"]]
                          : isSaved(kind) && wrappers.current[kind]?.hidden
                            ? [[kind, "saved"]]
                            : [],
                      ),
                    ),
              )
            }
            className="size-12 rounded border border-zinc-300 text-xl dark:border-zinc-700"
          >
            <span aria-hidden>⋮</span>
          </button>
        )}
      </div>
      {menu && (
        <ul className="flex flex-col gap-2">
          {listed.map((kind) => (
            <li key={kind} className="flex flex-col">
              <button type="button" onClick={() => open(kind)} className={buttonClass}>
                {FORM_NAMES[kind]}
                {menu[kind] && ` (${menu[kind]})`}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className={message ? "text-sm text-green-700" : "sr-only"}>
        {message}
      </p>
      {question && (
        <div ref={questionBox} role="alert" tabIndex={-1} className="flex scroll-mt-4 flex-col gap-2 text-sm">
          <p>
            {FORM_NAMES[question.kind]} isn&apos;t finished. Start over with{" "}
            {question.batchIds.length === 1 ? "this batch" : "these batches"}? If you keep it, what you just picked
            isn&apos;t used.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => begin(question, true)} className={buttonClass}>
              Yes
            </button>
            <button
              type="button"
              onClick={() => {
                setQuestion(undefined);
                wanted.current = question.kind;
              }}
              className={buttonClass}
            >
              Keep it
            </button>
          </div>
        </div>
      )}
      {(Object.keys(FORM_NAMES) as FormKind[]).map((kind) => {
        const slot = slots[kind];
        if (!slot) return null;
        const onTyping = () => typed.current.add(kind);
        return (
          <div
            key={`${kind}-${slot.n}`}
            ref={(el) => {
              if (!el) return;
              wrappers.current[kind] = el;
              return () => {
                delete wrappers.current[kind];
              };
            }}
            data-n={slot.n}
            hidden={shown !== kind}
            onInputCapture={onTyping}
            onChangeCapture={onTyping}
            // Much is picked with buttons, e.g. a zone or "Tick all".
            onClickCapture={(e) => {
              if ((e.target as Element).closest("button")) onTyping();
            }}
            className="scroll-mt-4"
          >
            {form(kind, slot)}
          </div>
        );
      })}
      {needs}
      <div className="flex w-full flex-col gap-4">
        {children}
        {/* So a first-time grower doesn't have to find the menu. */}
        {isEmpty && !isShowing && (
          <div className="flex flex-wrap gap-2">
            {(["add", "pop"] as const)
              .filter((kind) => items.includes(kind))
              .map((kind) => (
                <button key={kind} type="button" onClick={() => open(kind)} className={buttonClass}>
                  {FORM_NAMES[kind]}
                </button>
              ))}
          </div>
        )}
      </div>
    </SeveralStartContext>
  );
}
