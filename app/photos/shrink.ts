import { dayInFile, fitSize, SMALL_SIDE } from "./photo-rules";

// Runs in the browser. Draws a photo again as a JPEG, which makes it smaller, turns an iPhone's HEIC
// into something every device shows, and leaves out where it was taken, which phones write into a file.

export type DrawnPhoto = { photo: Blob; small: Blob; width: number; height: number };

async function draw(image: ImageBitmap, size: { width: number; height: number }, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext("2d")!.drawImage(image, 0, 0, size.width, size.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
  // Safari only lets go of the memory once it's empty, and several full photos would fill it.
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("Couldn't draw the photo");
  return blob;
}

/** The day the camera wrote into the file, if there is one. */
export const dayOf = async (file: Blob) => dayInFile(await file.slice(0, 200_000).arrayBuffer());

/** Throws if this browser can't open the file. */
export async function drawPhoto(file: Blob, longSide?: number): Promise<DrawnPhoto> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const size = fitSize(image.width, image.height, longSide);
    const photo = await draw(image, size, longSide ? 0.85 : 0.92);
    const small = await draw(image, fitSize(image.width, image.height, SMALL_SIDE), 0.75);
    return { photo, small, ...size };
  } finally {
    image.close();
  }
}
