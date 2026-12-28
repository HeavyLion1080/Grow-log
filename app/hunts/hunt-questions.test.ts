import { describe, expect, it } from "vitest";
import { lostBackups, type QuestionPlant, questionsLeft, weekScoresToAsk } from "./hunt-questions";

const at = (day: string) => new Date(`${day}T12:00:00Z`);
const clock = { day: "2026-12-28", timeZone: "UTC" };
/** On this day of its stage today. */
const plant = (stage: QuestionPlant["stage"], day: number, more: Partial<QuestionPlant> = {}): QuestionPlant => ({
  id: "a", name: "A #1", label: "A", stage, stageStartedAt: new Date(at(clock.day).getTime() - (day - 1) * 86_400_000),
  hasSprouted: true, isAsked: true, skipped: [], isRooted: true, isAutoflower: false, isSexKnown: true, isMother: false, hasBackup: true, isBackupLost: false,
  ratings: [], events: [], ...more,
});
const event = (type: QuestionPlant["events"][number]["type"], day: string, more = {}) => ({ type, occurredAt: at(day), hasWeight: true, isUnfinished: false, isTrimmedWet: false, ...more });
const rated = (day: string, ...aspects: QuestionPlant["ratings"][number]["aspect"][]) => aspects.map((aspect) => ({ aspect, occurredAt: at(day) }));
const ask = (p: QuestionPlant, c = clock) => questionsLeft(p, c);

describe("lostBackups (T322)", () => {
  const lost = { isBackupLost: true, hasBackup: false };
  it("names a pheno once, and says when it's late for a cut", () => {
    expect(lostBackups([plant("Flower", 30, lost), plant("Flower", 30, { ...lost, id: "b" })], clock)).toEqual([{ name: "A #1", isLate: true }]);
    expect(lostBackups([plant("Flower", 30, lost), plant("Veg", 9, { ...lost, id: "b" })], clock)).toEqual([{ name: "A #1", isLate: false }]);
    expect(lostBackups([plant("Flower", 21, lost)], clock)).toEqual([{ name: "A #1", isLate: false }]);
  });
  it("says nothing where a backup isn't asked for", () => {
    for (const more of [{ isBackupLost: false }, { isAsked: false }, { isAutoflower: true }, { skipped: ["backup"] }]) {
      expect(lostBackups([plant("Veg", 9, { ...lost, ...more })], clock)).toEqual([]);
    }
    expect(lostBackups([plant("Dried", 3, lost)], clock)).toEqual([]);
  });
});

describe("by stage", () => {
  it("asks a cut only whether it rooted, once it could have", () => {
    expect(ask(plant("Clone", 7, { isRooted: false }))).toEqual([]);
    expect(ask(plant("Clone", 8, { isRooted: false }))).toEqual(["rooted"]);
    expect(ask(plant("Clone", 20))).toEqual([]);
  });
  it("waits for a seed to come up", () => {
    expect(ask(plant("Seedling", 3, { hasSprouted: false }))).toEqual([]);
    expect(ask(plant("Seedling", 3))).toEqual(["vigor"]);
    expect(ask(plant("Seedling", 8, { hasSprouted: false }))).toEqual(["vigor"]);
  });
  it("asks veg for vigor and height, then a backup and sex", () => {
    const unknown = { isSexKnown: false, hasBackup: false };
    expect(ask(plant("Veg", 14, unknown))).toEqual(["vigor", "height"]);
    expect(ask(plant("Veg", 15, unknown))).toEqual(["vigor", "nodes", "branching", "height", "backup"]);
    // How it's built is asked once in veg, not every week.
    const built = rated("2026-12-20", "nodes", "branching");
    expect(ask(plant("Veg", 22, { ...unknown, ratings: built }))).toEqual(["vigor", "height", "sex", "backup"]);
    expect(ask(plant("Veg", 22, { ...unknown, ratings: built, isAutoflower: true }))).toEqual(["vigor", "height", "sex"]);
  });
  it("asks early flower for the stretch, pistils and a late backup, and buds from week 4", () => {
    const flipped = { events: [event("flipped", "2026-12-01")] };
    expect(ask(plant("Flower", 6, flipped))).toEqual(["vigor", "height"]);
    expect(ask(plant("Flower", 7, { ...flipped, hasBackup: false }))).toEqual(["vigor", "height", "first_pistils", "backup"]);
    expect(ask(plant("Flower", 22, { hasBackup: false }))).toEqual(["frost", "density", "stacking", "terps", "height"]);
    expect(ask(plant("Flower", 36))).toEqual(["leafiness", "frost", "density", "stacking", "terps"]);
    expect(ask(plant("Flower", 50))).toContain("amber");
  });
  it("asks for the weights, and a smoke review after two weeks", () => {
    expect(ask(plant("Dried", 3, { events: [event("harvested", "2026-12-10"), event("dry_done", "2026-12-26", { hasWeight: false })] }))).toEqual(["dry_weight", "trimmed"]);
    const dried = [event("harvested", "2026-12-01", { isTrimmedWet: true }), event("dry_done", "2026-12-14")];
    expect(ask(plant("Dried", 15, { events: dried }))).toEqual(["smoke_review"]);
    expect(ask(plant("Dried", 15, { events: [...dried, event("trimmed", "2026-12-15", { isUnfinished: true }), event("smoke_review", "2026-12-20")] }))).toEqual(["trimmed"]);
  });
  it("asks nothing while it dries, of one that isn't asked, or what's turned off", () => {
    expect(ask(plant("Drying", 5))).toEqual([]);
    expect(ask(plant("Veg", 30, { isAsked: false }))).toEqual([]);
    expect(ask(plant("Veg", 5, { skipped: ["height"] }))).toEqual(["vigor"]);
  });
});

describe("by week", () => {
  it("counts a score from the plant's own week, and asks again the next one", () => {
    // Veg day 10 today: its week started on Dec 26.
    const p = plant("Veg", 10, { ratings: rated("2026-12-26", "vigor"), events: [event("height", "2026-12-25")] });
    expect(ask(p)).toEqual(["height"]);
    expect(ask(p, { ...clock, day: "2027-01-01" })).toEqual(["height"]);
    expect(ask(p, { ...clock, day: "2027-01-02" })).toEqual(["vigor", "nodes", "branching", "height"]);
  });
  it("doesn't ask again right after a score from the last day of a week", () => {
    expect(ask(plant("Veg", 8, { ratings: rated("2026-12-27", "vigor"), events: [event("height", "2026-12-26")] }))).toEqual([]);
  });
  it("goes by the last 7 days without a start date", () => {
    const p = plant("Flower", 1, { stageStartedAt: undefined, ratings: rated("2026-12-22", "frost", "density", "stacking") });
    expect(ask(p)).toEqual(["terps"]);
  });
  it("keeps a card as it is while it's scored today", () => {
    const p = plant("Flower", 26, { ratings: [...rated("2026-12-26", "frost"), ...rated("2026-12-28", "terps", "density", "stacking")] });
    expect(weekScoresToAsk(p, clock)).toEqual(["density", "stacking", "terps"]);
    expect(ask(p)).toEqual(["height"]);
  });
});
