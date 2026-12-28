// What the taps say (T329). Plain functions, so they're tested without a browser.

export type Tap = { deviceId: string; at: Date; page: string; kind: "open" | "tap" | "save"; label: string | null };

/** After this long without a tap, what comes next is something new. */
const PAUSE_MS = 30 * 60_000;

/** A path with every ID taken out, e.g. "/batches/[id]". */
export function pageOf(path: string): string {
  return path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "[id]").slice(0, 100);
}

const PAGE_NAMES: Record<string, string> = {
  "/": "Home",
  "/batches/[id]": "A batch",
  "/plants/[id]": "A plant",
  "/rooms/[id]": "A room",
  "/runs/[id]": "A run",
  "/phenos/[id]": "A pheno",
  "/phenos/keepers": "Keepers",
  "/phenos/compare": "Compare phenos",
  "/hunts": "Pheno hunts",
  "/hunts/[id]": "A hunt",
  "/hunts/[id]/score": "Score plants",
  "/hunts/[id]/compare": "Compare plants",
  "/weigh": "Weights",
  "/programs": "Feeding and IPM",
  "/codes": "Codes to scan",
};

/** "/batches" is "Batches". A page without a name of its own shows its path. */
export function pageName(page: string): string {
  const own = PAGE_NAMES[page];
  if (own) return own;
  const word = /^\/([a-z]+)$/.exec(page)?.[1];
  return word ? word[0].toUpperCase() + word.slice(1) : page;
}

/** A button's words without what it's about, e.g. "Keep #4" is "Keep", so one button counts as one. */
export function plainLabel(words: string): string {
  const plain = words.replace(/\s+/g, " ").split(/[#"\u201c\d(:]/)[0].trim();
  return (plain || "a button").slice(0, 60);
}

/** Each device's taps in order, cut where it was put down for a while. */
function sittings(taps: Tap[]): Tap[][] {
  const byDevice = Map.groupBy(taps, (t) => t.deviceId);
  return [...byDevice.values()].flatMap((own) => {
    const cut: Tap[][] = [];
    for (const tap of own.toSorted((a, b) => a.at.getTime() - b.at.getTime())) {
      const last = cut.at(-1)?.at(-1);
      if (last && tap.at.getTime() - last.at.getTime() <= PAUSE_MS) cut.at(-1)!.push(tap);
      else cut.push([tap]);
    }
    return cut;
  });
}

const middle = (numbers: number[]) => numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)];

/** Everything, most often first, and then the one that takes the most taps. */
const mostFirst = <T extends { times: number; taps: number }>(rows: T[]) =>
  rows.sort((a, b) => b.times - a.times || b.taps - a.taps);

export type Walk = { path: string; times: number; taps: number };

/**
 * The ways to a Save, e.g. "Home, Batches, A batch: Log event", how often each was walked and how many
 * taps it usually took. Going back Home starts over, and so does a Save.
 */
export function walks(taps: Tap[]): Walk[] {
  const found = new Map<string, number[]>();
  for (const sitting of sittings(taps)) {
    let pages: string[] | undefined;
    let count = 0;
    let button = "";
    for (const tap of sitting) {
      if (tap.kind === "open") {
        if (tap.page === "/") {
          pages = ["/"];
          count = 0;
        } else if (pages && pages.at(-1) !== tap.page) pages.push(tap.page);
        button = "";
        continue;
      }
      if (!pages) continue;
      count++;
      if (tap.kind === "tap") {
        // The first button on the page says what for, e.g. Log event, not what was picked in its form.
        if (tap.label && !tap.label.startsWith("box: ")) button ||= tap.label;
        continue;
      }
      // Save again after an error or a question isn't a path of its own.
      if (pages[0] !== "/" && !button) continue;
      const path = `${pages.map(pageName).join(", ")}: ${button || tap.label || "Save"}`;
      found.set(path, [...(found.get(path) ?? []), count]);
      // Something else done from here is a path of its own, without Home in it.
      count = 0;
      button = "";
      pages = [tap.page];
    }
  }
  return mostFirst([...found].map(([path, counts]) => ({ path, times: counts.length, taps: middle(counts) })));
}

/** Pages opened right after each other, whichever way, e.g. "Batches and Rooms, 14 times". Home doesn't count. */
export function pagePairs(taps: Tap[]): { pages: [string, string]; times: number }[] {
  const found = new Map<string, number>();
  for (const sitting of sittings(taps)) {
    const opened = sitting.filter((t) => t.kind === "open" && t.page !== "/").map((t) => t.page);
    for (let i = 1; i < opened.length; i++) {
      if (opened[i] === opened[i - 1]) continue;
      const key = [opened[i - 1], opened[i]].sort().join(" ");
      found.set(key, (found.get(key) ?? 0) + 1);
    }
  }
  return [...found]
    .map(([key, times]) => ({ pages: key.split(" ").map(pageName) as [string, string], times }))
    .sort((a, b) => b.times - a.times);
}

/** Every button that was used, and how often. `boxes` in forms are left out. */
export function buttonCounts(taps: Tap[]): { page: string; label: string; times: number }[] {
  const used = taps.filter((t) => t.kind !== "open" && t.label && !t.label.startsWith("box: "));
  return [...Map.groupBy(used, (t) => `${t.page} ${t.label}`).values()]
    .map((own) => ({ page: pageName(own[0].page), label: own[0].label!, times: own.length }))
    .sort((a, b) => b.times - a.times || a.label.localeCompare(b.label));
}
