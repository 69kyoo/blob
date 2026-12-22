import { cookies } from "next/headers";
import { ACCESS, expiresAt } from "@/lib/server/session";

// Hands the page its own short-lived access token. The proxy has already renewed it if needed.
export async function GET() {
  const token = (await cookies()).get(ACCESS)?.value;
  const headers = { "cache-control": "no-store" };
  if (!token) return Response.json({ token: null }, { status: 401, headers });
  return Response.json({ token, expires_at: expiresAt(token) }, { headers });
}
