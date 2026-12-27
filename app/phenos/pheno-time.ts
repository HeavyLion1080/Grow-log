import type { FlowerTime } from "../strains/flower-time";

/** A pheno's own time and its strain's kind as one text, so a form left open can't save over a change. */
export const phenoTimeKey = (isAutoflower: boolean, own?: FlowerTime) =>
  JSON.stringify([isAutoflower, own?.min ?? null, own?.max ?? null]);
