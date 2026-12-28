// Reads the answers of the photo storage (T330). Plain functions, tested without it.

export type StoredFile = { name: string; bytes: number };

/** One page of a bucket's list, and where the next one starts. */
export function readList(xml: string): { files: StoredFile[]; next?: string } {
  const text = (part: string, tag: string) => part.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1].replaceAll("&amp;", "&").replaceAll("&quot;", '"');
  if (!xml.includes("<ListBucketResult")) throw new Error("The storage didn't answer with a list of files.");
  const files = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map(([, part]) => ({ name: text(part, "Key") ?? "", bytes: Number(text(part, "Size")) }));
  if (files.some((f) => !f.name || !Number.isFinite(f.bytes))) throw new Error("The list of files couldn't be read.");
  const isMore = text(xml, "IsTruncated") === "true";
  const next = text(xml, "NextContinuationToken");
  if (isMore && !next) throw new Error("The list of files stopped halfway.");
  return { files, next: isMore ? next : undefined };
}

/** Only names the app gives, so a name can never point outside the backup folder. */
export const isPhotoFile = (name: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-small)?\.jpg$/.test(name);

/** What still has to be saved: not there yet, or cut off halfway. */
export const toSave = (stored: StoredFile[], saved: ReadonlyMap<string, number>) => stored.filter((f) => saved.get(f.name) !== f.bytes);
