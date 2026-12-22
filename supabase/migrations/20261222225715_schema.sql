-- Blob: tables, constraints, indexes. No access is granted here; see the policies migration.

create schema if not exists private;
revoke all on schema private from public;

-- Functions are private until granted explicitly.
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema private revoke execute on functions from public;
alter default privileges revoke execute on functions from public;

-- ───────────── roles & permissions
create table public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]{1,31}$'),
  name text not null check (char_length(name) between 2 and 32),
  rank int not null check (rank between 0 and 100),
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.permissions (
  key text primary key,
  category text not null,
  description text not null
);

create table public.role_permissions (
  role_id uuid not null references public.roles on delete cascade,
  permission_key text not null references public.permissions on delete cascade,
  primary key (role_id, permission_key)
);
create index on public.role_permissions (permission_key);

-- ───────────── people
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 280),
  avatar_path text check (avatar_path ~ ('^' || id::text || '/[a-z0-9-]+\.(webp|jpg|png)$')),
  aura text not null default 'violet'
    check (aura in ('violet','orchid','magenta','rose','indigo','dusk','prism','eclipse')),
  aura_form text not null default 'drift' check (aura_form in ('calm','drift','pulse')),
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references public.profiles on delete cascade,
  role_id uuid not null references public.roles on delete cascade,
  granted_by uuid references public.profiles on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role_id)
);
create index on public.user_roles (role_id);
create index on public.user_roles (granted_by);

create table public.user_settings (
  user_id uuid primary key references public.profiles on delete cascade,
  theme text not null default 'system' check (theme in ('system','light','dark')),
  reduce_motion boolean not null default false,
  share_presence boolean not null default true,
  tour_completed_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ───────────── invitations
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  code_hash bytea not null unique,
  code_hint text not null,
  note text not null default '' check (char_length(note) <= 120),
  max_uses int not null default 1 check (max_uses between 1 and 500),
  use_count int not null default 0 check (use_count >= 0),
  expires_at timestamptz,
  grants_role_id uuid references public.roles on delete cascade,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references public.profiles on delete set null,
  check (use_count <= max_uses)
);
create index on public.invitations (created_at desc);
create index on public.invitations (created_by);
create index on public.invitations (revoked_by);
create index on public.invitations (grants_role_id);

create table public.invitation_redemptions (
  user_id uuid primary key references public.profiles on delete cascade,
  invitation_id uuid not null references public.invitations on delete cascade,
  redeemed_at timestamptz not null default now()
);
create index on public.invitation_redemptions (invitation_id);

-- A ticket is what allows one row into auth.users. Written only by auth_begin_registration.
create table private.registration_tickets (
  email text primary key,
  username text not null,
  invitation_id uuid not null references public.invitations on delete cascade,
  created_at timestamptz not null default now()
);
create index on private.registration_tickets (invitation_id);

-- ───────────── conversations
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct','group')),
  dm_key text unique,
  name text check (char_length(btrim(name)) between 1 and 60),
  description text not null default '' check (char_length(description) <= 280),
  image_path text check (image_path ~ ('^' || id::text || '/[a-z0-9-]+\.(webp|jpg|png)$')),
  members_can_invite boolean not null default false,
  created_by uuid references public.profiles on delete set null,
  last_message_id bigint,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check ((kind = 'direct') = (dm_key is not null)),
  check (kind = 'direct' or name is not null)
);
create index on public.conversations (created_by);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  last_read_id bigint not null default 0,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index on public.conversation_members (user_id);

create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations on delete cascade,
  sender_id uuid references public.profiles on delete set null,
  kind text not null default 'text' check (kind in ('text','system')),
  body text not null,
  reply_to_id bigint,
  nonce uuid,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  unique (id, conversation_id),
  unique (sender_id, nonce),
  -- a reply can only point inside its own conversation
  foreign key (reply_to_id, conversation_id) references public.messages (id, conversation_id),
  check (deleted_at is not null or char_length(body) between 1 and 4000)
);
create index on public.messages (conversation_id, id desc);
create index on public.messages (sender_id, created_at desc);
create index on public.messages (reply_to_id, conversation_id) where reply_to_id is not null;

-- Future-ready: readable by participants, not writable yet.
create table public.message_reactions (
  message_id bigint not null references public.messages on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create index on public.message_reactions (user_id);

-- ───────────── safety
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles on delete set null,
  target_id uuid references public.profiles on delete set null,
  message_id bigint references public.messages on delete set null,
  message_snapshot text,
  category text not null check (category in ('spam','harassment','inappropriate','impersonation','other')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  resolution_note text not null default '' check (char_length(resolution_note) <= 500),
  handled_by uuid references public.profiles on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.reports (status, created_at desc);
create index on public.reports (reporter_id);
create index on public.reports (target_id);
create index on public.reports (message_id);
create index on public.reports (handled_by);
create unique index reports_one_open_per_message on public.reports (reporter_id, message_id)
  where status = 'open' and message_id is not null;

create table public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  target_id uuid not null references public.profiles on delete cascade,
  actor_id uuid references public.profiles on delete set null,
  type text not null check (type in ('warn','mute','suspend','remove_message')),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  report_id uuid references public.reports on delete set null,
  expires_at timestamptz,
  lifted_at timestamptz,
  lifted_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index on public.moderation_actions (created_at desc);
create index on public.moderation_actions (target_id, type) where lifted_at is null;
create index on public.moderation_actions (target_id);
create index on public.moderation_actions (actor_id);
create index on public.moderation_actions (lifted_by);
create index on public.moderation_actions (report_id);

create table public.community_settings (
  id boolean primary key default true check (id),
  registration_open boolean not null default true,
  messages_per_minute int not null default 40 check (messages_per_minute between 5 and 200),
  max_group_size int not null default 50 check (max_group_size between 3 and 100),
  welcome_message text not null default 'You made it in. Say something.' check (char_length(welcome_message) <= 160),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.audit_logs (created_at desc);
create index on public.audit_logs (actor_id);

create table private.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count int not null
);
create index on private.rate_limits (window_start);

-- sha256 of the secret shared by the Next.js server and the auth-gateway function.
create table private.gateway_secret (
  id boolean primary key default true check (id),
  secret_hash bytea not null
);

-- ───────────── built-in roles
insert into public.roles (key, name, rank, is_system) values
  ('user','User',0,true), ('vip','VIP',20,true), ('moderator','Moderator',40,true),
  ('admin','Admin',80,true), ('owner','Owner',100,true);

insert into public.permissions (key, category, description) values
  ('chat.send','Messaging','Send and edit messages'),
  ('groups.create','Messaging','Create groups'),
  ('profile.edit','Profile','Edit their own profile'),
  ('vip.auras','Profile','Use the Prism and Eclipse auras'),
  ('users.read','Community','See the member directory with roles and restrictions'),
  ('reports.review','Moderation','Read and resolve reports'),
  ('moderation.restrict','Moderation','Warn, mute and suspend members'),
  ('moderation.remove','Moderation','Remove reported messages'),
  ('invitations.manage','Administration','Create and revoke invitations'),
  ('roles.assign','Administration','Give roles to members'),
  ('roles.manage','Administration','Create and delete roles, set their permissions'),
  ('settings.manage','Administration','Change community settings'),
  ('audit.read','Administration','Read the audit log'),
  ('owner.settings','Ownership','Open and close registration');

insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r join public.permissions p on
  case r.key
    when 'user' then p.key in ('chat.send','groups.create','profile.edit')
    when 'vip' then p.key in ('chat.send','groups.create','profile.edit','vip.auras')
    when 'moderator' then p.key in ('chat.send','groups.create','profile.edit','vip.auras',
      'users.read','reports.review','moderation.restrict','moderation.remove')
    when 'admin' then p.key <> 'owner.settings'
    else true
  end;

insert into public.community_settings default values;
