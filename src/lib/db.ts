"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { BlobError } from "./errors";

let held: { token: string; expires_at: number } | null = null;
let asking: Promise<string | null> | null = null;

/** The access token lives in memory only and is renewed through our own server. */
async function accessToken(): Promise<string | null> {
  if (held && held.expires_at - Date.now() / 1000 > 60) return held.token;
  asking ??= (async () => {
    try {
      const res = await fetch("/api/token", { cache: "no-store" });
      if (res.status === 401) {
        window.location.assign("/enter");
        return null;
      }
      if (!res.ok) return held?.token ?? null;
      held = await res.json();
      return held!.token;
    } catch {
      return held?.token ?? null;
    } finally {
      asking = null;
    }
  })();
  return asking;
}

let client: SupabaseClient | null = null;
export function db(): SupabaseClient {
  client ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { accessToken });
  return client;
}

type Result<T> = { data: T; error: { message: string; details?: string | null; code?: string } | null };

/** Resolves with data or throws a BlobError that `explain` can put into words. */
export async function ask<T>(query: PromiseLike<Result<unknown>>): Promise<T> {
  let result: Result<unknown>;
  try {
    result = await query;
  } catch {
    throw new BlobError("offline");
  }
  const { data, error } = result;
  if (error) {
    if (error.code === "P0001") throw new BlobError(error.message, error.details ?? "");
    if (typeof navigator !== "undefined" && !navigator.onLine) throw new BlobError("offline");
    if (error.code === "40P01") throw new BlobError("busy"); // two games settled at once; asking again is enough
    console.error("[blob]", error.message);
    throw new BlobError(error.code === "23514" ? "invalid" : "unknown");
  }
  return data as T;
}
