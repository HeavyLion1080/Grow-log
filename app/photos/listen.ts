// The phone's own speech to text (T319). Not every browser has it, and some send the sound to their maker.

type Recognition = {
  lang: string;
  maxAlternatives: number;
  start(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function maker(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const canListen = () => maker() !== undefined;

/** Listens for one sentence. `onDone` gets the ways it can be written, or none if nothing was heard. Returns how to stop. */
export function listen(onDone: (texts: string[], problem?: string) => void): () => void {
  const Maker = maker();
  if (!Maker) {
    onDone([]);
    return () => {};
  }
  const ear = new Maker();
  let isDone = false;
  const done = (texts: string[], problem?: string) => {
    if (isDone) return;
    isDone = true;
    onDone(texts, problem);
  };
  ear.lang = "en-US";
  ear.maxAlternatives = 5;
  ear.onresult = (e) => done(Array.from(e.results[0], (r) => r.transcript));
  ear.onerror = (e) => done([], e.error === "not-allowed" || e.error === "service-not-allowed" ? "The microphone isn't allowed here. Tap the plant instead." : undefined);
  ear.onend = () => done([]);
  try {
    ear.start();
  } catch {
    done([]);
  }
  return () => {
    isDone = true;
    ear.abort();
  };
}
