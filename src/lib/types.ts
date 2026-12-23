import type { AuraForm, AuraKey } from "./auras";
import type { Decor } from "./decor";

export type Profile = {
  id: string; username: string; display_name: string; bio: string; avatar_path: string | null;
  aura: AuraKey; aura_form: AuraForm; onboarded_at: string | null; created_at: string;
  /** Missing until the database has the column. */
  decor?: Decor;
};
export type Theme = "system" | "light" | "dark";
export type Settings = {
  user_id: string; theme: Theme; reduce_motion: boolean; share_presence: boolean; share_reads: boolean; tour_completed_at: string | null;
};
export type Restriction = { id?: string; type: "mute" | "suspend"; reason: string; expires_at: string | null };
export type Permission =
  | "chat.send" | "groups.create" | "profile.edit" | "vip.auras" | "users.read" | "reports.review" | "moderation.restrict"
  | "moderation.remove" | "invitations.manage" | "roles.assign" | "roles.manage" | "settings.manage" | "audit.read" | "owner.settings"
  | "casino.play";
export type Access = { active: boolean; rank: number; permissions: Permission[]; restrictions: Restriction[]; warnings: { id: string; reason: string; created_at: string }[];
  /** People I blocked. */
  blocked: string[]; announcement: { text: string; at: string } | null };
export type CommunitySettings = {
  registration_open: boolean; messages_per_minute: number; max_group_size: number; welcome_message: string; announcement: string; announced_at: string | null;
};
/** One emoji and who chose it. */
export type Reaction = { e: string; u: string[] };
export type Message = {
  id: number; conversation_id: string; sender_id: string | null; kind: "text" | "system"; body: string;
  reply_to_id: number | null; nonce: string | null; created_at: string; edited_at: string | null; deleted_at: string | null;
  /** Counts changes; the higher one is the later copy. */
  rev: number; reactions: Reaction[]; image_path: string | null; image_width: number | null; image_height: number | null;
  pinned_at: string | null; pinned_by: string | null;
};
export type GroupRole = "owner" | "admin" | "member";
export type Conversation = {
  id: string; kind: "direct" | "group"; name: string | null; description: string; image_path: string | null;
  members_can_invite: boolean; my_role: GroupRole; last_read_id: number; last_message_at: string;
  last_message: Message | null; unread: number; member_ids: string[]; pinned: boolean; muted: boolean;
};
export type Member = { conversation_id: string; user_id: string; role: GroupRole; joined_at: string };
export type Role = { id: string; key: string; name: string; rank: number; is_system: boolean };
export type ReportCategory = "spam" | "harassment" | "inappropriate" | "impersonation" | "other";
export type Report = {
  id: string; reporter_id: string | null; target_id: string | null; message_id: number | null; message_snapshot: string | null; image_path: string | null;
  category: ReportCategory; details: string; status: "open" | "resolved" | "dismissed"; resolution_note: string;
  handled_by: string | null; handled_at: string | null; created_at: string;
};
export type ModerationAction = {
  id: string; target_id: string; actor_id: string | null; type: "warn" | "mute" | "suspend" | "remove_message"; reason: string;
  report_id: string | null; expires_at: string | null; lifted_at: string | null; lifted_by: string | null; created_at: string;
};
export type Invitation = {
  id: string; code_hint: string; note: string; max_uses: number; use_count: number; expires_at: string | null;
  created_by: string | null; created_at: string; revoked_at: string | null;
  invitation_redemptions: { user_id: string; redeemed_at: string }[];
};
export type AuditLog = {
  id: number; actor_id: string | null; action: string; target_type: string; target_id: string | null;
  metadata: Record<string, unknown>; created_at: string;
};
export type AdminMember = Pick<Profile, "id" | "username" | "display_name" | "avatar_path" | "aura" | "aura_form" | "created_at"> & {
  last_sign_in_at: string | null; role_ids: string[]; restrictions: (Restriction & { id: string })[]; total: number;
};
export type Overview = {
  members: number; joined_week: number; writers_week: number; groups: number; messages_day: number; open_reports: number; restricted: number;
  active_invitations: number; database_bytes: number; storage_bytes: number; daily: { day: string; count: number }[];
};
