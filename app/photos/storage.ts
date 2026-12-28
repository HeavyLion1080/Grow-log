import { AwsClient } from "aws4fetch";

// Server-side only. Where photo files are (T31): the Neon branch's own object storage, which speaks
// Amazon's S3. The bucket is private, so every link is signed and stops working by itself.

const BUCKET = "photos";

/** Undefined where photos aren't set up, e.g. on live before its storage is. */
function settings() {
  const { PHOTOS_ENDPOINT: endpoint, PHOTOS_KEY_ID: accessKeyId, PHOTOS_SECRET: secretAccessKey } = process.env;
  return endpoint && accessKeyId && secretAccessKey ? { endpoint, accessKeyId, secretAccessKey } : undefined;
}

export const hasPhotos = () => settings() !== undefined;

export const photoFile = (id: string, isSmall: boolean) => `${id.toLowerCase()}${isSmall ? "-small" : ""}.jpg`;

function connect() {
  const set = settings();
  if (!set) throw new Error("Photo storage isn't set up");
  const { endpoint, ...keys } = set;
  return {
    client: new AwsClient({ ...keys, service: "s3", region: "us-east-1", retries: 2 }),
    urlOf: (file: string) => `${endpoint.replace(/\/$/, "")}/${BUCKET}/${file}`,
  };
}

/** A link the device can send one file to, for 10 minutes. Only a JPEG of exactly this many bytes fits it. */
export async function uploadUrl(file: string, bytes: number): Promise<string> {
  const { client, urlOf } = connect();
  const signed = await client.sign(`${urlOf(file)}?X-Amz-Expires=600`, {
    method: "PUT",
    headers: { "content-type": "image/jpeg", "content-length": String(bytes) },
    aws: { signQuery: true, allHeaders: true },
  });
  return signed.url;
}

/** Signed as of the start of this stretch of hours, so the link stays the same and the browser can keep the photo. */
export const signedAt = (now: number, hours: number) =>
  new Date(Math.floor(now / (hours * 3600_000)) * hours * 3600_000).toISOString().replace(/[:-]|\.\d{3}/g, "");

/**
 * A link that shows a photo. Always sent as a JPEG, whatever was uploaded. It also works on a device
 * that was locked since, so a big photo's stops after 1 to 2 hours, and a small one's after 12 to 24.
 */
export async function viewUrl(id: string, isSmall: boolean): Promise<string> {
  const { client, urlOf } = connect();
  const hours = isSmall ? 12 : 1;
  const query = new URLSearchParams({
    "X-Amz-Expires": String(hours * 7200),
    "response-content-type": "image/jpeg",
    "response-cache-control": `private, max-age=${hours * 3600}, immutable`,
  });
  const signed = await client.sign(`${urlOf(photoFile(id, isSmall))}?${query}`, {
    aws: { signQuery: true, datetime: signedAt(Date.now(), hours) },
  });
  return signed.url;
}

/** Deletes an uploaded file. One that isn't there is fine. */
export async function deleteFile(file: string): Promise<void> {
  const { client, urlOf } = connect();
  const answer = await client.fetch(urlOf(file), { method: "DELETE" });
  if (!answer.ok && answer.status !== 404) throw new Error(`Photo storage answered ${answer.status}`);
}

/** How big an uploaded file is, or undefined if it isn't there. */
export async function fileBytes(file: string): Promise<number | undefined> {
  const { client, urlOf } = connect();
  const answer = await client.fetch(urlOf(file), { method: "HEAD" });
  if (answer.status === 404) return undefined;
  if (!answer.ok) throw new Error(`Photo storage answered ${answer.status}`);
  return Number(answer.headers.get("content-length"));
}
