"use client";
import { ask, db } from "./db";
import type {
  AdminMember, AuditLog, CommunitySettings, Conversation, GroupRole, Invitation, Member, Message, ModerationAction, Overview,
  Permission, Profile, Report, ReportCategory, Role, Settings, Access,
} from "./types";

export const rpc = <T,>(name: string, args?: Record<string, unknown>) => ask<T>(db().rpc(name, args));
export const PAGE = 40, PHOTOS = 30, HITS = 30;

export const api = {
  // me
  access: () => rpc<Access>("my_access"),
  saveProfile: (id: string, patch: Partial<Profile>) => ask<Profile>(db().from("profiles").update(patch).eq("id", id).select().single()),
  saveSettings: (id: string, patch: Partial<Settings>) =>
    ask<Settings>(db().from("user_settings").update(patch).eq("user_id", id).select().single()),

  // people
  people: (ids: string[]) => ask<Profile[]>(db().from("profiles").select("*").in("id", ids)),
  searchPeople: (term: string, limit = 20) => {
    const q = term.toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, "").trim();
    let query = db().from("profiles").select("*").not("onboarded_at", "is", null).order("display_name").limit(limit);
    if (q) query = query.or(`username.ilike.%${q.replace(/_/g, "\\_")}%,display_name.ilike.%${q.replace(/_/g, "\\_")}%`);
    return ask<Profile[]>(query);
  },
  rolesOf: (ids: string[]) =>
    ask<{ user_id: string; role_id: string }[]>(db().from("user_roles").select("user_id, role_id").in("user_id", ids)),
  roles: () => ask<Role[]>(db().from("roles").select("*").order("rank", { ascending: false })),

  // conversations
  conversations: () => rpc<Conversation[]>("list_conversations"),
  startDirect: (user: string) => rpc<string>("start_direct", { p_user: user }),
  messages: (conversation: string, before?: number, limit = PAGE) => {
    let q = db().from("messages").select("*").eq("conversation_id", conversation).order("id", { ascending: false }).limit(limit);
    if (before) q = q.lt("id", before);
    return ask<Message[]>(q);
  },
  messagesSince: (conversation: string, after: number) =>
    ask<Message[]>(db().from("messages").select("*").eq("conversation_id", conversation).gt("id", after).order("id").limit(200)),
  messagesById: (ids: number[]) => ask<Message[]>(db().from("messages").select("*").in("id", ids)),
  send: (conversation: string, body: string, nonce: string, replyTo: number | null, image: { path: string; width: number; height: number } | null = null) =>
    rpc<Message>("send_message", { p_conversation: conversation, p_body: body, p_nonce: nonce, p_reply_to: replyTo, p_image: image }),
  react: (id: number, emoji: string, on: boolean) => rpc<Message>("react", { p_message: id, p_emoji: emoji, p_on: on }),
  pin: (id: number, on: boolean) => rpc<Message>("pin_message", { p_message: id, p_on: on }),
  pinned: (conversation: string) =>
    ask<Message[]>(db().from("messages").select("*").eq("conversation_id", conversation).not("pinned_at", "is", null).order("pinned_at", { ascending: false }).limit(30)),
  photos: (conversation: string, before?: number) => {
    let q = db().from("messages").select("*").eq("conversation_id", conversation).not("image_path", "is", null).order("id", { ascending: false }).limit(PHOTOS);
    if (before) q = q.lt("id", before);
    return ask<Message[]>(q);
  },
  searchMessages: (term: string, conversation?: string, before?: number) =>
    rpc<Message[]>("search_messages", { p_query: term, p_conversation: conversation ?? null, p_before: before ?? null }),
  reads: (conversation: string) => rpc<{ user_id: string; last_read_id: number }[]>("conversation_reads", { p_conversation: conversation }),
  setPrefs: (conversation: string, pinned: boolean, muted: boolean) =>
    rpc<void>("set_conversation_prefs", { p_conversation: conversation, p_pinned: pinned, p_muted: muted }),
  setBlock: (user: string, on: boolean) => rpc<void>("set_block", { p_user: user, p_on: on }),
  edit: (id: number, body: string) => rpc<Message>("edit_message", { p_message: id, p_body: body }),
  remove: (id: number) => rpc<Message>("delete_message", { p_message: id }),
  markRead: (conversation: string, message: number) => rpc<void>("mark_read", { p_conversation: conversation, p_message: message }),

  // groups
  createGroup: (name: string, description: string, members: string[]) =>
    rpc<string>("create_group", { p_name: name, p_description: description, p_members: members }),
  updateGroup: (id: string, g: { name: string; description: string; image_path: string | null; members_can_invite: boolean }) =>
    rpc<void>("update_group", { p_conversation: id, p_name: g.name, p_description: g.description, p_image_path: g.image_path, p_members_can_invite: g.members_can_invite }),
  members: (id: string) => ask<Member[]>(db().from("conversation_members").select("conversation_id, user_id, role, joined_at").eq("conversation_id", id).order("joined_at")),
  addMembers: (id: string, users: string[]) => rpc<void>("add_group_members", { p_conversation: id, p_members: users }),
  removeMember: (id: string, user: string) => rpc<void>("remove_group_member", { p_conversation: id, p_user: user }),
  setGroupRole: (id: string, user: string, role: GroupRole) => rpc<void>("set_group_role", { p_conversation: id, p_user: user, p_role: role }),
  leaveGroup: (id: string) => rpc<void>("leave_group", { p_conversation: id }),

  // safety
  report: (r: { category: ReportCategory; details: string; message?: number; user?: string }) =>
    rpc<void>("submit_report", { p_category: r.category, p_details: r.details, p_message: r.message ?? null, p_user: r.user ?? null }),

  // control room
  overview: () => rpc<Overview>("admin_overview"),
  adminMembers: (search: string, offset = 0, limit = 30, filter = "all") =>
    rpc<AdminMember[]>("admin_members", { p_search: search, p_limit: limit, p_offset: offset, p_filter: filter }),
  invitations: () => ask<Invitation[]>(db().from("invitations")
    .select("id, code_hint, note, max_uses, use_count, expires_at, created_by, created_at, revoked_at, invitation_redemptions(user_id, redeemed_at)")
    .order("created_at", { ascending: false }).limit(200)),
  createInvitation: (note: string, maxUses: number, expiresAt: string | null) =>
    rpc<{ id: string; code: string }>("create_invitation", { p_note: note, p_max_uses: maxUses, p_expires_at: expiresAt }),
  revokeInvitation: (id: string) => rpc<void>("revoke_invitation", { p_invitation: id }),
  permissions: () => ask<{ key: Permission; category: string; description: string }[]>(db().from("permissions").select("*").order("category")),
  rolePermissions: () => ask<{ role_id: string; permission_key: Permission }[]>(db().from("role_permissions").select("*").limit(1000)),
  setMemberRole: (user: string, role: string, granted: boolean) => rpc<void>("set_member_role", { p_user: user, p_role: role, p_granted: granted }),
  createRole: (name: string, rank: number) => rpc<string>("create_role", { p_name: name, p_rank: rank }),
  deleteRole: (id: string) => rpc<void>("delete_role", { p_role: id }),
  setRolePermission: (role: string, permission: Permission, granted: boolean) =>
    rpc<void>("set_role_permission", { p_role: role, p_permission: permission, p_granted: granted }),
  transferOwnership: (user: string) => rpc<void>("transfer_ownership", { p_user: user }),
  reports: (status: Report["status"]) =>
    ask<Report[]>(db().from("reports").select("*").eq("status", status).order("created_at", { ascending: false }).limit(100)),
  resolveReport: (id: string, status: "resolved" | "dismissed", note: string) =>
    rpc<void>("resolve_report", { p_report: id, p_status: status, p_note: note }),
  removeReportedMessage: (report: string, reason: string) => rpc<void>("remove_reported_message", { p_report: report, p_reason: reason }),
  moderate: (user: string, type: "warn" | "mute" | "suspend", reason: string, minutes: number | null, report?: string) =>
    rpc<void>("moderate_user", { p_user: user, p_type: type, p_reason: reason, p_minutes: minutes, p_report: report ?? null }),
  liftModeration: (action: string) => rpc<void>("lift_moderation", { p_action: action }),
  moderationActions: () =>
    ask<ModerationAction[]>(db().from("moderation_actions").select("*").order("created_at", { ascending: false }).limit(100)),
  /** `about` is the first word of the action, like member or role. */
  auditLogs: (before?: number, about = "") => {
    let q = db().from("audit_logs").select("*").order("id", { ascending: false }).limit(50);
    if (before) q = q.lt("id", before);
    if (about) q = q.like("action", `${about}.%`);
    return ask<AuditLog[]>(q);
  },
  community: () => ask<CommunitySettings>(db().from("community_settings").select("*").single()),
  saveCommunity: (s: CommunitySettings) => rpc<void>("update_community_settings", {
    p_messages_per_minute: s.messages_per_minute, p_max_group_size: s.max_group_size,
    p_welcome_message: s.welcome_message, p_registration_open: s.registration_open }),
  announce: (text: string) => rpc<void>("set_announcement", { p_text: text }),
};
