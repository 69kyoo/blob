import { NextResponse, type NextRequest } from "next/server";
import { ACCESS, REFRESH, SUPABASE_URL, accessCookie, expiresAt, refresh, refreshCookie, type Tokens } from "@/lib/server/session";

function policy(nonce: string) {
  const dev = process.env.NODE_ENV === "development";
  const host = new URL(SUPABASE_URL).host;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: https://${host}`,
    "font-src 'self'",
    `connect-src 'self' https://${host} wss://${host}${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export async function proxy(request: NextRequest) {
  const access = request.cookies.get(ACCESS)?.value;
  const renew = request.cookies.get(REFRESH)?.value;
  let fresh: Tokens | null = null;
  let ended = false;

  if (renew && expiresAt(access) - Date.now() / 1000 < 90) {
    const result = await refresh(renew);
    if (result === null) {
      ended = true;
      request.cookies.delete(ACCESS);
      request.cookies.delete(REFRESH);
    } else if (result !== "retry") {
      fresh = result;
      request.cookies.set(ACCESS, fresh.access_token);
      request.cookies.set(REFRESH, fresh.refresh_token);
    }
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = policy(nonce);
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", csp);
  headers.set("x-nonce", nonce);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", csp);
  if (fresh) {
    response.cookies.set(accessCookie(fresh));
    response.cookies.set(refreshCookie(fresh));
  }
  if (ended) {
    response.cookies.delete(ACCESS);
    response.cookies.delete(REFRESH);
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"] };
