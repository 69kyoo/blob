// End-to-end check against a real Supabase project. Use a fresh project: it creates accounts named t_*.
// Needs a founding code:  select private.bootstrap_owner_invitation();
//   BLOB_TEST_OWNER_CODE=XXXX-... npm run test:live
import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL, KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.BLOB_GATEWAY_SECRET, founding = process.env.BLOB_TEST_OWNER_CODE;
if (!founding) { console.error("Set BLOB_TEST_OWNER_CODE"); process.exit(2); }

let passed = 0; const failed = [];
const check = (name, ok, info) => { ok ? passed++ : failed.push(name); console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : "  " + JSON.stringify(info)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(100); } return false; };

const gateway = async (body, s = secret) => {
  const r = await fetch(`${URL_}/functions/v1/auth-gateway`, { method: "POST", headers: { "content-type": "application/json", apikey: KEY, "x-blob-gateway": s }, body: JSON.stringify({ ip: "test-" + run, ...body }) });
  return r.json();
};
const run = randomBytes(3).toString("hex");
const password = randomBytes(12).toString("base64url");
const client = (token) => createClient(URL_, KEY, { ...(token ? { accessToken: async () => token } : {}), auth: { persistSession: false } });
const people = {};
async function join(role, code) {
  const username = `t_${role}_${run}`;
  const r = await gateway({ action: "register", username, password, code });
  if (r.status !== "ok") throw new Error(`register ${role}: ${JSON.stringify(r)}`);
  const id = JSON.parse(Buffer.from(r.session.access_token.split(".")[1], "base64url")).sub;
  return (people[role] = { id, username, token: r.session.access_token, refresh: r.session.refresh_token, db: client(r.session.access_token) });
}
const code = (e) => e?.message;

// ── accounts
check("gateway hides itself without the secret", (await gateway({ action: "login", username: "x", password: "y" }, "wrong".repeat(10))).status === "not_found");
check("registration refuses a made-up code", (await gateway({ action: "register", username: `t_no_${run}`, password, code: "AAAA-BBBB-CCCC-DDDD" })).status === "invalid_invitation");
{
  const { error } = await client().auth.signUp({ email: `t_${run}@example.com`, password });
  check("Supabase's own sign-up endpoint is closed", !!error, error);
}
const owner = await join("owner", founding);
const invite = async (n) => (await owner.db.rpc("create_invitation", { p_note: "live test", p_max_uses: n })).data.code;
const shared = await invite(5);
const [admin, mod, vip, ann, bob] = await Promise.all(["admin", "mod", "vip", "ann", "bob"].map((r) => join(r, shared)));
check("used-up invitation is refused", (await gateway({ action: "register", username: `t_late_${run}`, password, code: shared })).status === "invalid_invitation");
{
  const one = await invite(1);
  const both = await Promise.all(["race1", "race2"].map((r) => gateway({ action: "register", username: `t_${r}_${run}`, password, code: one })));
  check("one-use invitation survives a race", both.filter((r) => r.status === "ok").length === 1, both.map((b) => b.status));
  check("taken username is refused", (await gateway({ action: "register", username: ann.username, password, code: await invite(1) })).status === "username_taken");
}
const [good, bad, nobody] = await Promise.all([
  gateway({ action: "login", username: ann.username.toUpperCase(), password }),
  gateway({ action: "login", username: ann.username, password: "wrong-password" }),
  gateway({ action: "login", username: "t_nobody_" + run, password: "wrong-password" })]);
check("login works, any letter case", good.status === "ok", good.status);
check("wrong password and unknown name look the same", bad.status === "wrong_credentials" && JSON.stringify(bad) === JSON.stringify(nobody), [bad, nobody]);
{
  const r = await Promise.all(Array.from({ length: 8 }, () => gateway({ action: "login", username: bob.username, password: "nope-nope-nope", ip: "flood-" + run })));
  check("repeated failures are rate limited", r.some((x) => x.status === "rate_limited"), r.map((x) => x.status));
  check("the same person elsewhere is not locked out", (await gateway({ action: "login", username: bob.username, password })).status === "ok");
}
{
  const { error } = await createClient(URL_, KEY, { global: { headers: { Authorization: `Bearer ${ann.token}` } } }).from("profiles").select("id").limit(1);
  const r = await fetch(`${URL_}/auth/v1/user`, { method: "PUT", headers: { apikey: KEY, authorization: `Bearer ${ann.token}`, "content-type": "application/json" }, body: JSON.stringify({ email: `t_${run}@example.com` }) });
  check("the internal identity can't be changed", !error && !r.ok, r.status);
}

// ── roles
const { data: roles } = await owner.db.from("roles").select("id,key");
const role = Object.fromEntries(roles.map((r) => [r.key, r.id]));
for (const [p, k] of [[admin, "admin"], [mod, "moderator"], [vip, "vip"]]) {
  const { error } = await owner.db.rpc("set_member_role", { p_user: p.id, p_role: role[k], p_granted: true });
  check(`owner makes ${k}`, !error, error);
}
const refused = async (name, q, want) => { const { error } = await q; check(name, !!error && (!want || code(error) === want), error); };
await Promise.all([
  refused("user can't grant roles", ann.db.rpc("set_member_role", { p_user: ann.id, p_role: role.admin, p_granted: true }), "forbidden"),
  refused("user can't insert a role directly", ann.db.from("user_roles").insert({ user_id: ann.id, role_id: role.owner })),
  refused("moderator can't create invitations", mod.db.rpc("create_invitation", { p_note: "", p_max_uses: 1 }), "forbidden"),
  refused("admin can't make an owner", admin.db.rpc("set_member_role", { p_user: ann.id, p_role: role.owner, p_granted: true }), "outranked"),
  refused("admin can't demote the owner", admin.db.rpc("set_member_role", { p_user: owner.id, p_role: role.owner, p_granted: false }), "outranked"),
  refused("admin can't close registration", admin.db.rpc("update_community_settings", { p_messages_per_minute: 40, p_max_group_size: 50, p_welcome_message: "x", p_registration_open: false }), "forbidden"),
  refused("user can't use a VIP aura", ann.db.from("profiles").update({ aura: "prism" }).eq("id", ann.id), "vip_only"),
  refused("nobody reads invitation hashes", owner.db.from("invitations").select("code_hash")),
  refused("members can't call the login functions", ann.db.rpc("auth_begin_login", { p_username: bob.username, p_ip: "x" })),
]);
check("vip uses a VIP aura", !(await vip.db.from("profiles").update({ aura: "prism" }).eq("id", vip.id)).error);
{
  const { data: r, error } = await admin.db.rpc("create_role", { p_name: "Tester " + run, p_rank: 30 });
  check("admin creates a role", !error, error);
  check("admin sets its permissions", !(await admin.db.rpc("set_role_permission", { p_role: r, p_permission: "users.read", p_granted: true })).error);
  check("admin deletes it", !(await admin.db.rpc("delete_role", { p_role: r })).error);
}
{
  const anon = client();
  const all = await Promise.all(["profiles", "messages", "conversations", "invitations", "user_roles", "audit_logs", "roles"].map((t) => anon.from(t).select("*").limit(1)));
  check("a visitor reads nothing", all.every((r) => r.error || r.data.length === 0));
}

// ── realtime + messaging
const listen = async (p, topic, event, allowed = true) => {
  const got = []; let status;
  await p.db.realtime.setAuth(p.token);
  const ch = p.db.channel(topic, { config: { private: true } }).on("broadcast", { event }, (m) => got.push(m.payload));
  ch.subscribe((s) => { status = s; });
  // a brand new project can refuse the very first join while Realtime wakes up; the client retries by itself
  await until(() => status === "SUBSCRIBED" || (!allowed && status), 20000);
  return { got, ch, get status() { return status; } };
};
const { data: dm } = await ann.db.rpc("start_direct", { p_user: bob.id });
const [bobFeed, spy, spyConv, annConv, bobConv] = await Promise.all([
  listen(bob, `user:${bob.id}`, "message"), listen(vip, `user:${bob.id}`, "message", false), listen(owner, `conv:${dm}`, "typing", false),
  listen(ann, `conv:${dm}`, "typing"), listen({ ...bob, db: client(bob.token) }, `conv:${dm}`, "typing")]);
check("own feed opens", bobFeed.status === "SUBSCRIBED", bobFeed.status);
check("someone else's feed is refused", spy.status !== "SUBSCRIBED", spy.status);
check("typing in a stranger's conversation is refused, even to the owner", spyConv.status !== "SUBSCRIBED", spyConv.status);
const nonce = randomUUID(), started = Date.now();
const { data: m, error: sendError } = await ann.db.rpc("send_message", { p_conversation: dm, p_body: "hello bob", p_nonce: nonce });
check("send", !sendError && m.body === "hello bob", sendError);
const arrived = await until(() => bobFeed.got.length > 0);
check(`message arrives live (${Date.now() - started} ms)`, arrived && bobFeed.got[0].message.body === "hello bob");
await annConv.ch.send({ type: "broadcast", event: "typing", payload: { user_id: ann.id } });
check("typing signal arrives", await until(() => bobConv.got.length > 0));
check("retry does not duplicate", (await ann.db.rpc("send_message", { p_conversation: dm, p_body: "hello bob", p_nonce: nonce })).data.id === m.id);
const { data: reply } = await bob.db.rpc("send_message", { p_conversation: dm, p_body: "hi ann", p_nonce: randomUUID(), p_reply_to: m.id });
check("reply", reply?.reply_to_id === m.id);
await refused("can't edit someone else's message", bob.db.rpc("edit_message", { p_message: m.id, p_body: "changed" }), "not_found");
await refused("can't delete someone else's message", bob.db.rpc("delete_message", { p_message: m.id }), "not_found");
await refused("can't write to the table directly", ann.db.from("messages").update({ body: "x" }).eq("id", m.id));
check("edit own", (await ann.db.rpc("edit_message", { p_message: m.id, p_body: "hello Bob" })).data?.edited_at);
{
  const { data: list } = await ann.db.rpc("list_conversations");
  check("list shows unread and preview", list.length === 1 && list[0].unread === 1 && list[0].last_message.body === "hi ann", list);
  await ann.db.rpc("mark_read", { p_conversation: dm, p_message: reply.id });
  check("mark read", (await ann.db.rpc("list_conversations")).data[0].unread === 0);
  const eyes = await Promise.all([owner, admin, mod, vip].map(async (p) => [
    (await p.db.from("messages").select("id").eq("conversation_id", dm)).data, (await p.db.from("conversations").select("id").eq("id", dm)).data,
    (await p.db.from("conversation_members").select("user_id").eq("conversation_id", dm)).data]));
  check("no other role can read the conversation", eyes.flat().every((r) => r?.length === 0), eyes);
}

// ── groups
const { data: group, error: groupError } = await ann.db.rpc("create_group", { p_name: "Test group", p_description: "", p_members: [bob.id, vip.id] });
check("create group", !!group, groupError);
await refused("member can't rename the group", bob.db.rpc("update_group", { p_conversation: group, p_name: "x", p_description: "", p_image_path: null, p_members_can_invite: false }), "forbidden");
check("remove a member", !(await ann.db.rpc("remove_group_member", { p_conversation: group, p_user: vip.id })).error);
check("removed member loses access", (await vip.db.from("messages").select("id").eq("conversation_id", group)).data.length === 0);
check("owner leaves, ownership moves", !(await ann.db.rpc("leave_group", { p_conversation: group })).error
  && (await bob.db.from("conversation_members").select("role").eq("conversation_id", group).eq("user_id", bob.id)).data[0].role === "owner");

// ── storage
{
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const put = (p, bucket, path, type = "image/png") => p.db.storage.from(bucket).upload(path, png, { contentType: type });
  const mine = `${ann.id}/${randomUUID()}.png`;
  check("upload own avatar", !(await put(ann, "avatars", mine)).error);
  check("others see it through a signed link", !!(await bob.db.storage.from("avatars").createSignedUrl(mine, 60)).data?.signedUrl);
  await refused("can't upload into someone else's folder", put(ann, "avatars", `${bob.id}/${randomUUID()}.png`));
  await refused("can't upload an SVG", put(ann, "avatars", `${ann.id}/${randomUUID()}.svg`, "image/svg+xml"));
  check("group picture by its owner", !(await put(bob, "group-images", `${group}/${randomUUID()}.png`)).error);
  await refused("group picture by an outsider", put(ann, "group-images", `${group}/${randomUUID()}.png`));
  check("a visitor can't fetch it", !(await fetch(`${URL_}/storage/v1/object/public/avatars/${mine}`)).ok);
  check("delete own avatar", !(await ann.db.storage.from("avatars").remove([mine])).error);
}

// ── safety
check("report", !(await bob.db.rpc("submit_report", { p_category: "spam", p_details: "test", p_message: m.id })).error);
const { data: reports } = await mod.db.from("reports").select("*").eq("message_id", m.id);
check("moderator sees the reported text only", reports.length === 1 && reports[0].message_snapshot === "hello Bob", reports);
check("others don't see reports", (await ann.db.from("reports").select("id")).data.length === 0);
check("moderator removes the message", !(await mod.db.rpc("remove_reported_message", { p_report: reports[0].id, p_reason: "test" })).error
  && (await bob.db.from("messages").select("body,deleted_at").eq("id", m.id).single()).data.body === "");
check("moderator resolves", !(await mod.db.rpc("resolve_report", { p_report: reports[0].id, p_status: "resolved", p_note: "" })).error);
await refused("moderator can't mute an admin", mod.db.rpc("moderate_user", { p_user: admin.id, p_type: "mute", p_reason: "x", p_minutes: 5 }), "outranked");
{
  const say = (p, t) => p.db.rpc("send_message", { p_conversation: dm, p_body: t, p_nonce: randomUUID() });
  for (let i = 0; i < 3; i++) await say(ann, "buy this");
  await refused("fourth identical message is stopped", say(ann, "buy this"), "duplicate");
  const flood = await Promise.all(Array.from({ length: 16 }, (_, i) => say(ann, "flood " + i)));
  check("flood is stopped", flood.some((r) => code(r.error) === "rate_limited") && flood.filter((r) => !r.error).length <= 10, flood.map((f) => code(f.error)));
}
await mod.db.rpc("moderate_user", { p_user: ann.id, p_type: "mute", p_reason: "flooding", p_minutes: 5 });
await refused("muted member can't send", ann.db.rpc("send_message", { p_conversation: dm, p_body: "let me", p_nonce: randomUUID() }), "muted");
await mod.db.rpc("moderate_user", { p_user: ann.id, p_type: "suspend", p_reason: "test", p_minutes: 5 });
check("suspended member reads nothing with a live token", (await ann.db.from("messages").select("id")).data.length === 0 && (await ann.db.from("profiles").select("id")).data.length === 1);
check("suspended member can't sign in", (await gateway({ action: "login", username: ann.username, password })).status === "suspended");
{
  const { data: a } = await mod.db.from("moderation_actions").select("id,type").eq("target_id", ann.id).is("lifted_at", null).in("type", ["mute", "suspend"]);
  for (const x of a) await mod.db.rpc("lift_moderation", { p_action: x.id });
  check("lifted member is back", (await ann.db.from("messages").select("id")).data.length > 0);
}

// ── sessions, password, settings, log
{
  const fresh = randomBytes(12).toString("base64url");
  check("password change needs the current one", (await gateway({ action: "change_password", token: ann.token, password: "wrong-wrong", next: fresh })).status === "wrong_credentials");
  check("password change", (await gateway({ action: "change_password", token: ann.token, password, next: fresh })).status === "ok");
  check("new password works, old one doesn't", (await gateway({ action: "login", username: ann.username, password: fresh })).status === "ok"
    && (await gateway({ action: "login", username: ann.username, password })).status === "wrong_credentials");
  const renew = (t) => fetch(`${URL_}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: KEY, "content-type": "application/json" }, body: JSON.stringify({ refresh_token: t }) });
  check("other sessions ended", !(await renew(ann.refresh)).ok);
  const r = await renew(bob.refresh); const s = await r.json();
  check("a session can be renewed", r.ok);
  await fetch(`${URL_}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey: KEY, authorization: `Bearer ${s.access_token}` } });
  check("signing out ends it", !(await renew(s.refresh_token)).ok);
}
await vip.db.from("user_settings").update({ theme: "dark" }).eq("user_id", vip.id);
check("theme is stored", (await vip.db.from("user_settings").select("theme").single()).data.theme === "dark");
check("no one reads another member's settings", (await owner.db.from("user_settings").select("user_id")).data.length === 1);
{
  const { data: log } = await admin.db.from("audit_logs").select("action");
  check("audit log has it all", ["invitation.create", "invitation.redeem", "role.grant", "role.create", "member.mute", "message.remove"].every((a) => log.some((l) => l.action === a)));
  check("moderator can't read the log", (await mod.db.from("audit_logs").select("id")).data.length === 0);
}
await Promise.all(Object.values(people).map((p) => p.db.removeAllChannels()));
console.log(`\n${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
