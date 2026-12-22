// The only code that sees both a username and the account's internal identity.
// Callable only by the Next.js server, which proves itself with a shared secret.
import { createClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL")!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
// Supplied by Supabase as {"default": "sb_..."}. The older single keys stop working at the end of 2026.
const key = (name: string, legacy: string) => JSON.parse(Deno.env.get(name) ?? "{}").default ?? Deno.env.get(legacy)!;
const admin = createClient(url, key("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"), options);
const visitor = () => createClient(url, key("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"), options);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

const strong = (p: string) => p.length >= 10 && new TextEncoder().encode(p).length <= 72;

type Session = { access_token: string; refresh_token: string; expires_in: number };
const pick = (s: Session) => ({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: s.expires_in });

async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data;
}

async function login(username: string, password: string, ip: string) {
  const gate = await rpc("auth_begin_login", { p_username: username, p_ip: ip });
  if (gate.status !== "ok") return gate;
  // An unknown name still goes through a password check, so both cases take about as long.
  const email = gate.email ?? `${crypto.randomUUID()}@members.blob.invalid`;
  const { data, error } = await visitor().auth.signInWithPassword({ email, password });
  if (error?.status === 429) return { status: "rate_limited", retry_after: 60 };
  if (error && error.status !== 400) throw error;
  if (!data.session || !gate.email) return { status: "wrong_credentials" };
  const { suspended } = await rpc("auth_finish_login", { p_user: data.user!.id, p_username: username, p_ip: ip });
  if (suspended) {
    await admin.auth.admin.signOut(data.session.access_token, "local");
    return { status: "suspended" };
  }
  return { status: "ok", session: pick(data.session) };
}

async function register(username: string, password: string, code: string, ip: string) {
  if (!strong(password)) return { status: "weak_password" };
  const gate = await rpc("auth_begin_registration", { p_username: username, p_code: code, p_ip: ip });
  if (gate.status !== "ok") return gate;
  const { error } = await admin.auth.admin.createUser({ email: gate.email, password, email_confirm: true });
  if (error) {
    if (error.code === "weak_password") return { status: "weak_password" };
    // The database rolled the account back: the name or the last invitation use went to someone else.
    console.error("createUser", error.status, error.code);
    return { status: "try_again" };
  }
  const { data, error: signInError } = await visitor().auth.signInWithPassword({ email: gate.email, password });
  if (signInError || !data.session) return { status: "created" };
  return { status: "ok", session: pick(data.session) };
}

async function changePassword(token: string, current: string, next: string, ip: string) {
  if (!strong(next)) return { status: "weak_password" };
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user?.email) return { status: "signed_out" };
  const gate = await rpc("auth_begin_login", { p_username: `password-change:${user.id}`, p_ip: ip });
  if (gate.status !== "ok") return gate;
  const check = await visitor().auth.signInWithPassword({ email: user.email, password: current });
  if (!check.data.session) return { status: "wrong_credentials" };
  const { error } = await admin.auth.admin.updateUserById(user.id, { password: next });
  if (error) return { status: "weak_password" };
  await admin.auth.admin.signOut(check.data.session.access_token, "others");
  return { status: "ok", session: pick(check.data.session) };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ status: "not_found" }, 404);
  try {
    const secret = req.headers.get("x-blob-gateway") ?? "";
    if (secret.length < 32 || !(await rpc("auth_gateway_ok", { p_secret: secret }))) return json({ status: "not_found" }, 404);
    const body = await req.json();
    const ip = text(body.ip, 64) || "unknown";
    const username = text(body.username, 40).trim().toLowerCase();
    const password = text(body.password, 200);
    switch (body.action) {
      case "login": return json(await login(username, password, ip));
      case "register": return json(await register(username, password, text(body.code, 64), ip));
      case "change_password": return json(await changePassword(text(body.token, 4096), password, text(body.next, 200), ip));
      default: return json({ status: "not_found" }, 404);
    }
  } catch (e) {
    console.error(e instanceof Error ? e.message : "unknown error");
    return json({ status: "unavailable" }, 500);
  }
});
