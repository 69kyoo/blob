"use server";
import { cookies, headers } from "next/headers";
import { ACCESS, PUBLISHABLE_KEY, REFRESH, SUPABASE_URL, accessCookie, refreshCookie, type Tokens } from "@/lib/server/session";

export type AuthStatus =
  | "ok" | "created" | "wrong_credentials" | "invalid_invitation" | "invalid_username" | "username_taken" | "weak_password"
  | "rate_limited" | "closed" | "suspended" | "signed_out" | "try_again" | "unavailable";
export type AuthResult = { status: AuthStatus; retryAfter?: number };

async function gateway(body: Record<string, unknown>): Promise<AuthResult> {
  const h = await headers();
  // Set by the host in front of Next.js. Vercel overwrites whatever the visitor sends.
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  let data: { status: AuthStatus; retry_after?: number; session?: Tokens };
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/auth-gateway`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: PUBLISHABLE_KEY, "x-blob-gateway": process.env.BLOB_GATEWAY_SECRET ?? "" },
      body: JSON.stringify({ ...body, ip }),
      cache: "no-store",
    });
    if (!res.ok) return { status: "unavailable" };
    data = await res.json();
  } catch {
    return { status: "unavailable" };
  }
  if (data.session) {
    const jar = await cookies();
    jar.set(accessCookie(data.session));
    jar.set(refreshCookie(data.session));
  }
  return { status: data.status, retryAfter: data.retry_after };
}

export async function signIn(username: string, password: string): Promise<AuthResult> {
  if (!/^[a-z0-9_]{3,20}$/i.test(String(username).trim()) || !password) return { status: "wrong_credentials" };
  return gateway({ action: "login", username, password: String(password) });
}

export async function signUp(username: string, password: string, code: string): Promise<AuthResult> {
  if (!/^[a-z0-9_]{3,20}$/i.test(String(username).trim())) return { status: "invalid_username" };
  if (String(password).length < 10) return { status: "weak_password" };
  return gateway({ action: "register", username, password: String(password), code: String(code) });
}

export async function changePassword(current: string, next: string): Promise<AuthResult> {
  const token = (await cookies()).get(ACCESS)?.value;
  if (!token) return { status: "signed_out" };
  return gateway({ action: "change_password", token, password: String(current), next: String(next) });
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(ACCESS)?.value;
  if (token) {
    await fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
      method: "POST", headers: { apikey: PUBLISHABLE_KEY, authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
  jar.delete(ACCESS);
  jar.delete(REFRESH);
}
