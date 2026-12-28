"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { NotedEvent } from "@/app/batches/day-counter";
import { formatCalendarDay } from "@/app/batches/format-day";
import { MAX_NOTES_LENGTH } from "@/app/batches/limits";
import { TestDatabaseNote } from "@/app/batches/test-database";
import { useToday } from "@/app/batches/use-today";
import { FileButton, Preview } from "./add-photos";
import { canListen, listen } from "./listen";
import { sendPhoto } from "./send";
import { dayOf } from "./shrink";
import { matchAny, type Target } from "./spoken";
import { dropWaiting, keepWaiting, loadWaiting, type Waiting } from "./waiting";

export type DeskBatch = {
  id: string;
  strain: string;
  number: number;
  label: string;
  tableId?: string;
  zone: string;
  events: NotedEvent[];
  plantCount: number;
  plants: { id: string; code: number }[];
};
export type DeskTable = { id: string; room: string; name: string };

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const buttonClass = "min-h-12 rounded border border-zinc-300 px-3 py-1 text-left dark:border-zinc-700";
const MIC_OFF = "photos-mic-off";
const noChange = () => () => {};
const nameOf = (t: { strain: string; number: number }) => `${t.strain} #${t.number}`;

/** Each batch, and its plants once they have IDs. */
const targetsOf = (batches: DeskBatch[]): Target[] =>
  batches.flatMap((b): Target[] => {
    const own = { batchId: b.id, strain: b.strain, number: b.number, zone: b.zone };
    // The one plant of a batch is the batch.
    const plants = b.plants.map((p) => ({ ...own, plantId: p.id, code: p.code }));
    return b.plants.length === 1 && b.plantCount === 1 ? plants : [own, ...plants];
  });

/** Takes photos table by table and sorts them, on the spot or after (T319). They wait on this device until they're sent. */
export function PhotoDesk({ tables, batches, openTable }: { tables: DeskTable[]; batches: DeskBatch[]; openTable?: string }) {
  const today = useToday();
  const [items, setItems] = useState<Waiting[]>();
  const [problem, setProblem] = useState<string>();
  const [tableId, setTableId] = useState("");
  const [caption, setCaption] = useState("");
  // The photo just taken. It isn't sent until the next one, so a wrong plant can still be changed.
  const [currentId, setCurrentId] = useState<string>();
  const [hearing, setHearing] = useState(false);
  const [heardProblem, setHeardProblem] = useState<string>();
  const [savedCount, setSavedCount] = useState(0);
  const [ticked, setTicked] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const hasMic = useSyncExternalStore(noChange, canListen, () => false);
  const [isMicOff, setIsMicOff] = useState(false);
  const stop = useRef<() => void>(undefined);
  // On a phone the plants to tap start below the screen.
  const currentRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (currentId) currentRef.current?.scrollIntoView();
  }, [currentId]);

  const refresh = useCallback(async () => {
    try {
      setItems(await loadWaiting());
    } catch {
      setItems([]);
      setProblem("This browser can't keep photos here, e.g. in a private window. Add them on a batch's page instead.");
    }
  }, []);
  // On every visit, since Next keeps a page that was left.
  useEffect(() => {
    let isHere = true;
    void Promise.resolve().then(() => {
      if (!isHere) return;
      void refresh();
      if (openTable && tables.some((t) => t.id === openTable)) setTableId(openTable);
      setIsMicOff(localStorage.getItem(MIC_OFF) === "1");
    });
    return () => {
      isHere = false;
      stop.current?.();
    };
  }, [refresh, openTable, tables]);

  const here = batches.filter((b) => b.tableId === tableId);
  const targets = targetsOf(here);
  const current = items?.find((i) => i.id === currentId);
  const toSort = (items ?? []).filter((i) => i.id !== currentId && !i.batchId);
  const toSend = (items ?? []).filter((i) => i.id !== currentId && i.batchId);

  const change = async (ids: string[], to: Partial<Waiting>) => {
    const changed = (items ?? []).filter((i) => ids.includes(i.id)).map((i) => ({ ...i, ...to }));
    setItems((old) => old?.map((i) => changed.find((c) => c.id === i.id) ?? i));
    await keepWaiting(changed);
  };

  // Sends one at a time, whatever was sorted. A photo that failed waits for "Send again" or the next one.
  const sending = useRef(false);
  const sendAll = useCallback(async (list: Waiting[]) => {
    if (sending.current || list.length === 0) return;
    sending.current = true;
    setIsSending(true);
    for (const item of list) {
      const batch = batches.find((b) => b.id === item.batchId);
      const error = batch
        ? await sendPhoto({ id: item.id, file: item.file, batchId: batch.id, events: batch.events, day: item.day, caption: item.caption, plantId: item.plantId })
        : "Its batch isn't on this list any more. Pick again whose photo it is.";
      if (!error) {
        await dropWaiting([item.id]);
        setItems((old) => old?.filter((i) => i.id !== item.id));
        setSavedCount((n) => n + 1);
      } else {
        const kept = { ...item, error, ...(!batch && { batchId: undefined, plantId: undefined }) };
        await keepWaiting([kept]);
        setItems((old) => old?.map((i) => (i.id === item.id ? kept : i)));
      }
    }
    sending.current = false;
    setIsSending(false);
  }, [batches]);
  // What's sorted goes by itself. One that failed doesn't try over and over.
  const fresh = toSend.filter((i) => !i.error);
  const freshKey = fresh.map((i) => i.id).join();
  useEffect(() => {
    if (freshKey && !isSending) void Promise.resolve().then(() => sendAll(fresh));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by which photos they are
  }, [freshKey, isSending, sendAll]);

  async function add(files: File[], isCamera: boolean) {
    const added = await Promise.all(
      files.map(async (file, i): Promise<Waiting> => {
        const day = isCamera ? undefined : await dayOf(file);
        return { id: crypto.randomUUID(), file, day: day && day <= today ? day : today, caption: caption.trim(), addedAt: Date.now() + i, tableId: tableId || undefined };
      }),
    );
    try {
      await keepWaiting(added);
      setProblem(undefined);
    } catch {
      setProblem("There's no room left on this device to keep photos. Send the ones below first.");
      return;
    }
    setItems((old) => [...(old ?? []), ...added]);
    setHeardProblem(undefined);
    if (!isCamera || added.length === 0) return;
    setCurrentId(added[0].id);
    if (targets.length === 1) await put(added[0], targets[0]);
    else if (hasMic && !isMicOff) hear(added[0]);
  }

  async function put(item: Waiting, target: Pick<Target, "batchId" | "plantId">) {
    const kept: Waiting = { ...item, batchId: target.batchId, plantId: target.plantId, said: undefined, error: undefined };
    await keepWaiting([kept]);
    setItems((old) => old?.map((i) => (i.id === item.id ? kept : i)));
  }

  function hear(item: Waiting) {
    setHeardProblem(undefined);
    setHearing(true);
    stop.current = listen((texts, micProblem) => {
      setHearing(false);
      if (micProblem) return setHeardProblem(micProblem);
      if (texts.length === 0) return setHeardProblem("Nothing heard. Say it again, or tap the plant.");
      const found = matchAny(texts, targets);
      if (found) return void put(item, found);
      const kept = { ...item, said: texts[0] };
      void keepWaiting([kept]);
      setItems((old) => old?.map((i) => (i.id === item.id ? kept : i)));
      setHeardProblem(`Heard “${texts[0]}”. That doesn't fit one plant here. Tap it, or sort this one later.`);
    });
  }

  if (!items || !today) return <p className="text-zinc-500">Loading photos…</p>;
  const currentTarget = current?.batchId && targets.find((t) => t.batchId === current.batchId && t.plantId === current.plantId);
  const closeCurrent = () => {
    stop.current?.();
    setHearing(false);
    setCurrentId(undefined);
  };

  return (
    <>
      <section className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Table</span>
          <select value={tableId} onChange={(e) => { closeCurrent(); setTableId(e.target.value); }} className={inputClass}>
            <option value="">Any, I&apos;ll sort them after</option>
            {[...Map.groupBy(tables, (t) => t.room)].map(([room, some]) => (
              <optgroup key={room} label={room}>
                {some.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">What are they of? (optional)</span>
          <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={MAX_NOTES_LENGTH} placeholder="e.g. bud structure" className={inputClass} />
        </label>
        {hasMic && tableId && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={!isMicOff}
              onChange={(e) => {
                setIsMicOff(!e.target.checked);
                localStorage.setItem(MIC_OFF, e.target.checked ? "0" : "1");
              }}
            />
            Listen after each photo, so I can say whose it is
          </label>
        )}
        {hasMic && tableId && !isMicOff && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Say the strain, number and zone, like &quot;Wild Berry number 4, A1&quot;. Some phones send the sound to Apple or Google to write it down.
          </p>
        )}
        {problem && <p role="alert" className="text-sm text-red-600">{problem}</p>}
        {!current && (
          <div className="flex flex-wrap gap-3">
            <FileButton label="Take a photo" isCamera isOff={false} onFiles={(f) => void add(f, true)} />
            <FileButton label="Pick from your photos" isOff={false} onFiles={(f) => void add(f, false)} />
          </div>
        )}
        <TestDatabaseNote />
      </section>

      {current && (
        <section ref={currentRef} aria-label="The photo just taken" className="scroll-mt-4 flex flex-col gap-3 rounded border border-zinc-300 p-4 dark:border-zinc-700">
          <div className="w-40"><Preview file={current.file} label="The photo just taken" /></div>
          {currentTarget ? (
            <p role="status">
              On <span className="font-medium">{nameOf(currentTarget)}</span>
              {currentTarget.code !== undefined && `, Plant ${currentTarget.code}`}, {currentTarget.zone}
            </p>
          ) : targets.length === 0 ? (
            <p>Kept to sort later.</p>
          ) : (
            <p className="font-medium">{hearing ? "Listening… whose photo is it?" : "Whose photo is it?"}</p>
          )}
          {heardProblem && !currentTarget && <p role="status" className="text-sm">{heardProblem}</p>}
          <div className="flex flex-wrap gap-3">
            <FileButton label="Take the next photo" isCamera isOff={false} onFiles={(f) => { closeCurrent(); void add(f, true); }} />
            {hasMic && !hearing && !currentTarget && targets.length > 0 && <button type="button" onClick={() => hear(current)} className={buttonClass}>Say it</button>}
            {current.batchId && targets.length > 1 && <button type="button" onClick={() => void change([current.id], { batchId: undefined, plantId: undefined })} className={buttonClass}>Wrong plant</button>}
            <button type="button" onClick={closeCurrent} className={buttonClass}>{current.batchId ? "Done" : "Sort it later"}</button>
          </div>
          {!current.batchId && targets.length > 0 && (
            <ul className="grid grid-cols-2 gap-2">
              {targets.map((t) => (
                <li key={`${t.batchId} ${t.plantId ?? ""}`}>
                  <button type="button" onClick={() => { stop.current?.(); setHearing(false); void put(current, t); }} className={`${buttonClass} h-full w-full text-sm wrap-anywhere`}>
                    {nameOf(t)}<br />
                    <span className="text-zinc-500">{t.zone}{t.code !== undefined && ` · Plant ${t.code}`}{t.code === undefined && here.some((b) => b.id === t.batchId && b.plants.length > 0) && " · the batch"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <p role="status" className="text-sm empty:hidden">
        {isSending ? `Sending ${toSend.length === 1 ? "1 photo" : `${toSend.length} photos`}…` : savedCount > 0 && `${savedCount === 1 ? "1 photo" : `${savedCount} photos`} saved with ${savedCount === 1 ? "its batch" : "their batches"}.`}
      </p>
      {!isSending && toSend.some((i) => i.error) && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Not sent yet ({toSend.filter((i) => i.error).length})</h2>
          <p role="alert" className="text-sm">{toSend.find((i) => i.error)?.error}</p>
          <button type="button" onClick={() => void sendAll(toSend)} className={`${buttonClass} self-start`}>Send again</button>
          <button type="button" onClick={() => void change(toSend.map((i) => i.id), { batchId: undefined, plantId: undefined, error: undefined })} className="self-start text-sm underline">Sort them again</button>
        </section>
      )}

      {toSort.length > 0 && (
        <SortList items={toSort} ticked={ticked.filter((id) => toSort.some((i) => i.id === id))} onTick={setTicked} batches={batches} tables={tables}
          onPut={(ids, to) => { setTicked([]); void change(ids, { ...to, said: undefined, error: undefined }); }}
          onDrop={async (ids) => { await dropWaiting(ids); setTicked([]); setItems((old) => old?.filter((i) => !ids.includes(i.id))); }}
        />
      )}
    </>
  );
}

/** Photos that fit no plant yet. Tick the ones of the same plant, then pick it. */
function SortList({ items, ticked, onTick, batches, tables, onPut, onDrop }: {
  items: Waiting[];
  ticked: string[];
  onTick: (ids: string[]) => void;
  batches: DeskBatch[];
  tables: DeskTable[];
  onPut: (ids: string[], to: { batchId: string; plantId?: string }) => void;
  onDrop: (ids: string[]) => void;
}) {
  const [isAsking, setIsAsking] = useState(false);
  const picked = items.filter((i) => ticked.includes(i.id));
  // All from one table: that table's plants come first.
  const tableId = picked.length > 0 && picked.every((i) => i.tableId === picked[0].tableId) ? picked[0].tableId : undefined;
  const places = [...Map.groupBy(batches, (b) => b.tableId)].sort(([a], [b]) => Number(b === tableId) - Number(a === tableId));
  const placeName = (id?: string) => {
    const table = tables.find((t) => t.id === id);
    return table ? `${table.room} · ${table.name}` : "No zone yet";
  };
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">To sort ({items.length})</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">These are only on this device until you say whose they are. Tick photos of the same plant, then pick it.</p>
      <ul className="grid grid-cols-3 gap-3">
        {items.map((i, n) => (
          <li key={i.id} className="flex flex-col gap-1 text-sm">
            <label htmlFor={`sort-${i.id}`}><Preview file={i.file} label={`Photo ${n + 1} to sort`} /></label>
            <label className="flex items-center gap-2">
                <input type="checkbox" id={`sort-${i.id}`} checked={ticked.includes(i.id)} onChange={(e) => onTick(e.target.checked ? [...ticked, i.id] : ticked.filter((id) => id !== i.id))} />
                {formatCalendarDay(i.day)}
            </label>
              {i.said && <span className="wrap-anywhere">Heard “{i.said}”</span>}
              {i.caption && <span className="text-zinc-500 wrap-anywhere">{i.caption}</span>}
              {i.error && <span className="text-red-600">{i.error}</span>}
          </li>
        ))}
      </ul>
      {items.length > 1 && picked.length < items.length && <button type="button" onClick={() => onTick(items.map((i) => i.id))} className="self-start text-sm underline">Tick all</button>}
      {picked.length > 0 && (
        // Stays in view while more are ticked.
        <div className="sticky bottom-0 flex flex-col gap-3 border-t border-zinc-300 bg-background py-3 dark:border-zinc-700">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">{picked.length === 1 ? "Whose photo is it?" : `Whose are these ${picked.length} photos?`}</span>
            <select
              value=""
              onChange={(e) => {
                const [batchId, plantId] = e.target.value.split(" ");
                onPut(picked.map((i) => i.id), { batchId, plantId });
              }}
              className={inputClass}
            >
              <option value="" disabled>Pick a batch</option>
              {places.map(([id, some]) => (
                <optgroup key={id ?? "none"} label={placeName(id)}>
                  {some.flatMap((b) => [
                    <option key={b.id} value={b.id}>{nameOf(b)} · {b.label}{b.zone && ` · ${b.zone}`}</option>,
                    ...b.plants.map((p) => <option key={p.id} value={`${b.id} ${p.id}`}>{nameOf(b)} · Plant {p.code}</option>),
                  ])}
                </optgroup>
              ))}
            </select>
          </label>
          {isAsking ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm">Delete {picked.length === 1 ? "it" : "them"} from this app? Your phone&apos;s own photos stay.</span>
              <button type="button" onClick={() => { setIsAsking(false); onDrop(picked.map((i) => i.id)); }} className="rounded bg-red-700 px-4 py-2 text-white">Delete</button>
              <button type="button" onClick={() => setIsAsking(false)} className="px-4 py-2">Keep</button>
            </div>
          ) : (
            <button type="button" onClick={() => setIsAsking(true)} className="self-start text-sm underline">Leave {picked.length === 1 ? "it" : "them"} out</button>
          )}
        </div>
      )}
    </section>
  );
}
