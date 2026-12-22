// Session cookies. Both are httpOnly: page scripts never see the refresh token.
export const ACCESS = "blob_at";
export const REFRESH = "blob_rt";

export type Tokens = { access_token: string; refresh_token: string; expires_in: number };

const base = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" } as const;
export const accessCookie = (t: Tokens) => ({ ...base, name: ACCESS, value: t.access_token, maxAge: t.expires_in });
export const refreshCookie = (t: Tokens) => ({ ...base, name: REFRESH, value: t.refresh_token, maxAge: 60 * 60 * 24 * 30 });

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

/** Expiry only decides when to refresh. Supabase verifies the signature on every request. */
export function expiresAt(token: string | undefined): number {
  try {
    return JSON.parse(Buffer.from(token!.split(".")[1]!, "base64url").toString()).exp ?? 0;
  } catch {
    return 0;
  }
}

/** null: the session is over. "retry": Supabase could not be reached, keep the cookies. */
export async function refresh(token: string): Promise<Tokens | null | "retry"> {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: PUBLISHABLE_KEY, "content-type": "application/json" },
      body: JSON.stringify({ refresh_token: token }),
      cache: "no-store",
    });
    if (res.ok) return (await res.json()) as Tokens;
    return res.status >= 500 || res.status === 429 ? "retry" : null;
  } catch {
    return "retry";
  }
}
