"use client";
import { ask, db } from "./db";
import { BlobError } from "./errors";

export type Bucket = "avatars" | "group-images";

/** Crops to a square, shrinks to 320px and re-encodes. Drops location and other metadata on the way. */
export async function shrink(file: File): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type) || file.size > 15_000_000) throw new BlobError("invalid");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new BlobError("invalid");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(320, side);
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.82));
  let out = await encode("image/webp");
  if (out?.type !== "image/webp") out = await encode("image/jpeg"); // some browsers answer with a large PNG instead
  if (!out) throw new BlobError("invalid");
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
