// Copies every photo file from the storage into backups/photos/ (T330): npm run photos:backup. A dump of
// the database only has the rows, not the files. Run again, it only fetches what's new. Photos are never
// changed, so a copy never gets old. To put lost files back: npm run photos:backup -- --put-back, which
// only sends files the storage doesn't have and never replaces one.
// Asks for the storage's address and keys, so live's are never saved in a file.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { AwsClient } from "aws4fetch";
import { askHidden } from "./docker-pg.mts";
import { isPhotoFile, readList, type StoredFile, toSave } from "./photo-files.mts";

const DIR = join("backups", "photos");
const isPuttingBack = process.argv.includes("--put-back");

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}
if (!process.stdin.isTTY) stop("Run this yourself in a terminal.");

const rl = createInterface({ input: process.stdin, output: process.stdout });
const endpoint = (await rl.question("Storage address (PHOTOS_ENDPOINT): ")).trim().replace(/\/$/, "");
rl.close();
if (!/^https:\/\/[^\s/]+$/.test(endpoint)) stop("That isn't an address like https://something.");
const accessKeyId = (await askHidden("Key ID (PHOTOS_KEY_ID, not shown): ")).trim();
const secretAccessKey = (await askHidden("Secret (PHOTOS_SECRET, not shown): ")).trim();
const client = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "us-east-1", retries: 3 });
const bucket = `${endpoint}/photos`;

async function ask(url: string, init?: RequestInit): Promise<Response> {
  const answer = await client.fetch(url, init);
  if (!answer.ok) throw new Error(`The storage answered ${answer.status}${answer.status === 403 ? ": check the key and secret" : ""}.`);
  return answer;
}

async function listFiles(): Promise<StoredFile[]> {
  const files: StoredFile[] = [];
  for (let next: string | undefined = ""; next !== undefined; ) {
    const query = new URLSearchParams({ "list-type": "2", ...(next && { "continuation-token": next }) });
    const page = readList(await (await ask(`${bucket}?${query}`)).text());
    files.push(...page.files);
    next = page.next;
  }
  return files;
}

const savedFiles = () => (existsSync(DIR) ? readdirSync(DIR).filter(isPhotoFile).map((name): StoredFile => ({ name, bytes: statSync(join(DIR, name)).size })) : []);
const sizes = (files: StoredFile[]) => new Map(files.map((f) => [f.name, f.bytes]));

try {
  const stored = (await listFiles()).filter((f) => isPhotoFile(f.name));
  if (isPuttingBack) {
    const there = sizes(stored);
    const lost = savedFiles().filter((f) => !there.has(f.name));
    if (lost.length === 0) stop("Nothing to put back: the storage has every photo in the backup.");
    const sure = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await sure.question(`Put ${lost.length} files back into ${endpoint}? (y/n) `)).trim().toLowerCase();
    sure.close();
    if (answer !== "y" && answer !== "yes") stop("Nothing was changed.");
    for (const f of lost) await ask(`${bucket}/${f.name}`, { method: "PUT", body: readFileSync(join(DIR, f.name)), headers: { "content-type": "image/jpeg" } });
    const missing = toSave(lost, sizes(await listFiles()));
    if (missing.length > 0) stop(`${missing.length} files didn't arrive. Run it again.`);
    console.log(`Put ${lost.length} files back.`);
  } else {
    mkdirSync(DIR, { recursive: true });
    const wanted = toSave(stored, sizes(savedFiles()));
    for (const [i, f] of wanted.entries()) {
      const bytes = Buffer.from(await (await ask(`${bucket}/${f.name}`)).arrayBuffer());
      // Its name only once it's whole, so a stopped backup never looks done.
      writeFileSync(join(DIR, `${f.name}.partial`), bytes);
      renameSync(join(DIR, `${f.name}.partial`), join(DIR, f.name));
      if ((i + 1) % 50 === 0) console.log(`${i + 1} of ${wanted.length}`);
    }
    const missing = toSave(stored, sizes(savedFiles()));
    if (missing.length > 0) stop(`${missing.length} files are still missing or cut off. Run it again.`);
    console.log(`${DIR} has all ${stored.length} files (${wanted.length} new). Copy that folder somewhere else too.`);
  }
} catch (err) {
  stop(`${(err as Error).message} Run it again to go on from here.`);
}
