"use client";
import { ask, db } from "./db";
import { BlobError } from "./errors";

export type Bucket = "avatars" | "group-images" | "message-images";

async function decode(file: File): Promise<ImageBitmap> {
  if (!/^image\/(png|jpeg|webp|gif|avif|bmp|heic|heif)$/.test(file.type) || file.size > 25_000_000) throw new BlobError("bad_image");
  try {
    return await createImageBitmap(file);
  } catch {
    throw new BlobError("bad_image");
  }
}
const encode = (canvas: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));

export type Photo = { blob: Blob; width: number; height: number; /** A local link for showing it before it is sent. */ url: string };
/** A photo for a message: at most 1600px, under a megabyte, without location or other metadata. */
export async function photo(file: File): Promise<Photo> {
  const bitmap = await decode(file);
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d")!;
  try {
    for (const [side, quality] of [[1600, 0.84], [1600, 0.7], [1200, 0.7], [900, 0.6]] as const) {
      const k = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * k));
      canvas.height = Math.max(1, Math.round(bitmap.height * k));
      pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      let blob = await encode(canvas, "image/webp", quality);
      if (blob?.type !== "image/webp") { // some browsers answer with a large PNG instead; JPEG has no transparency
        pen.globalCompositeOperation = "destination-over";
        pen.fillStyle = "#fff";
        pen.fillRect(0, 0, canvas.width, canvas.height);
        pen.globalCompositeOperation = "source-over";
        blob = await encode(canvas, "image/jpeg", quality);
      }
      if (blob && blob.size <= 1_000_000) return { blob, width: canvas.width, height: canvas.height, url: URL.createObjectURL(blob) };
    }
  } finally { bitmap.close(); }
  throw new BlobError("bad_image");
}

/** Crops to a square, shrinks to 320px and re-encodes. Drops location and other metadata on the way. */
export async function shrink(file: File): Promise<Blob> {
  const bitmap = await decode(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(320, side);
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let out = await encode(canvas, "image/webp", 0.82);
  if (out?.type !== "image/webp") out = await encode(canvas, "image/jpeg", 0.82); // some browsers answer with a large PNG instead
  if (!out) throw new BlobError("bad_image");
  return out;
}

/** Uploads into <folder>/ and removes the picture it replaces. Returns the new path. */
export async function upload(bucket: Bucket, folder: string, image: Blob, replaces?: string | null): Promise<string> {
  const ext = image.type === "image/webp" ? "webp" : image.type === "image/png" ? "png" : "jpg";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  await ask(db().storage.from(bucket).upload(path, image, { contentType: image.type, cacheControl: "31536000" }));
  if (replaces) void db().storage.from(bucket).remove([replaces]);
  return path;
}

/** Best effort: the database decides whether the file may go. */
export const discardImage = (bucket: Bucket, path: string) => void db().storage.from(bucket).remove([path]).catch(() => {});
/** Shows a picture that was sent from here without fetching it again. */
export const keepUrl = (bucket: Bucket, path: string, url: string) => void links.set(`${bucket}/${path}`, { url, until: Infinity });

// Signed links are asked for in one batch per tick and kept until shortly before they expire.
const TTL = 60 * 60 * 12;
const links = new Map<string, { url: string; until: number }>();
const waiting = new Map<Bucket, Map<string, ((url: string | null) => void)[]>>();

export function imageUrl(bucket: Bucket, path: string): Promise<string | null> {
  const known = links.get(`${bucket}/${path}`);
  if (known && known.until > Date.now()) return Promise.resolve(known.url);
  return new Promise((resolve) => {
    let batch = waiting.get(bucket);
    if (!batch) {
      batch = new Map();
      waiting.set(bucket, batch);
      setTimeout(() => void flush(bucket), 20);
    }
    batch.set(path, [...(batch.get(path) ?? []), resolve]);
  });
}
export const knownUrl = (bucket: Bucket, path: string) => {
  const k = links.get(`${bucket}/${path}`);
  return k && k.until > Date.now() ? k.url : null;
};

async function flush(bucket: Bucket) {
  const batch = waiting.get(bucket)!;
  waiting.delete(bucket);
  const { data } = await db().storage.from(bucket).createSignedUrls([...batch.keys()], TTL).catch(() => ({ data: null }));
  const found = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  for (const [path, resolvers] of batch) {
    const url = found.get(path) || null;
    if (url) links.set(`${bucket}/${path}`, { url, until: Date.now() + (TTL - 600) * 1000 });
    resolvers.forEach((r) => r(url));
  }
}
