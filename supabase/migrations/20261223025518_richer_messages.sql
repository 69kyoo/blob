-- Blob: reactions, photos, pinned messages, read receipts, search, blocking, notes to everyone.
-- Same rule as before: the browser reads through RLS, every write goes through a function that checks who is calling.

-- ───────────── what a message can carry
alter table public.messages
  add column rev int not null default 0,          -- counts changes, so a late old copy never replaces a newer one
  add column reactions jsonb not null default '[]',  -- kept by a trigger: [{"e": "❤️", "u": [user ids]}]
  add column image_path text,
  add column image_width int check (image_width between 1 and 4096),
  add column image_height int check (image_height between 1 and 4096),
  add column pinned_at timestamptz,
  add column pinned_by uuid references public.profiles on delete set null,
  add constraint messages_image_path_check check (image_path ~ ('^' || conversation_id::text || '/[0-9a-f-]{36}/[a-z0-9-]+\.(webp|jpg)$')),
  add constraint messages_image_size_check check ((image_path is null) = (image_width is null) and (image_path is null) = (image_height is null));

-- a photo can stand without words
do $$ declare c text; begin
  select conname into strict c from pg_catalog.pg_constraint
    where conrelid = 'public.messages'::regclass and contype = 'c' and pg_catalog.pg_get_constraintdef(oid) like '%char_length(body)%';
  execute format('alter table public.messages drop constraint %I', c);
end $$;
alter table public.messages add constraint messages_body_check
  check (deleted_at is not null or (char_length(body) <= 4000 and (char_length(body) >= 1 or image_path is not null)));

create unique index messages_image_path on public.messages (image_path) where image_path is not null;
create index messages_photos on public.messages (conversation_id, id desc) where image_path is not null;
create index messages_pinned on public.messages (conversation_id, pinned_at desc) where pinned_at is not null;
create index messages_pinned_by on public.messages (pinned_by) where pinned_by is not null;

alter table public.reports add column image_path text;
create index reports_image_path on public.reports (image_path) where image_path is not null;

alter table public.user_settings add column share_reads boolean not null default true;
grant update (share_reads) on public.user_settings to authenticated;

alter table public.community_settings
  add column announcement text not null default '' check (char_length(announcement) <= 280),
  add column announced_at timestamptz;

-- ───────────── private to one member: nobody else can see these, not even through the API
create table public.conversation_prefs (
  conversation_id uuid not null,
  user_id uuid not null,
  pinned boolean not null default false,
  muted boolean not null default false,
  primary key (conversation_id, user_id),
  foreign key (conversation_id, user_id) references public.conversation_members (conversation_id, user_id) on delete cascade
);
create table public.blocks (
  blocker_id uuid not null references public.profiles on delete cascade,
  blocked_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index on public.blocks (blocked_id);
alter table public.conversation_prefs enable row level security;
alter table public.blocks enable row level security;
revoke all on public.conversation_prefs, public.blocks from anon, authenticated;

-- How far someone has read is theirs to share, so it leaves the readable columns.
revoke select on public.conversation_members from authenticated;
grant select (conversation_id, user_id, role, joined_at) on public.conversation_members to authenticated;

-- ───────────── helpers
create function private.blocked_between(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a))
$$;

/* A direct conversation goes quiet, both ways, when either person blocked the other. Groups don't. */
create function private.is_quiet(p_conversation uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversations c join public.conversation_members m on m.conversation_id = c.id
    where c.id = p_conversation and c.kind = 'direct' and m.user_id <> auth.uid() and private.blocked_between(auth.uid(), m.user_id))
$$;

create function private.require_writer(p_conversation uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.require_sender();
begin
  if not private.in_conversation(p_conversation) then perform private.fail('not_found'); end if;
  if private.is_quiet(p_conversation) then perform private.fail('blocked'); end if;
  return u;
end $$;

-- ───────────── keeping rows straight
create function private.on_message_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.rev := old.rev + 1;
  if new.deleted_at is not null then  -- whoever deletes it, everything it carried goes
    new.body := ''; new.edited_at := null; new.reactions := '[]'; new.pinned_at := null; new.pinned_by := null;
    new.image_path := null; new.image_width := null; new.image_height := null;
  end if;
  return new;
end $$;
create trigger count_change before update on public.messages for each row execute function private.on_message_change();

create function private.on_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare i bigint := coalesce(new.message_id, old.message_id);
begin
  update public.messages set reactions = coalesce((
      select jsonb_agg(jsonb_build_object('e', emoji, 'u', people) order by first, emoji)
      from (select emoji, jsonb_agg(user_id order by created_at, user_id) as people, min(created_at) as first
        from public.message_reactions where message_id = i group by emoji) g), '[]')
    where id = i and deleted_at is null;
  return null;
end $$;
create trigger summarise after insert or delete on public.message_reactions for each row execute function private.on_reaction();

create or replace function private.on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.conversations set last_message_id = greatest(last_message_id, new.id), last_message_at = new.created_at where id = new.conversation_id;
  elsif new.deleted_at is not null and old.deleted_at is null then
    delete from public.message_reactions where message_id = new.id;
  end if;
  perform private.notify(m.user_id, 'message', jsonb_build_object('op', lower(tg_op), 'message', to_jsonb(new)))
    from public.conversation_members m where m.conversation_id = new.conversation_id;
  return null;
end $$;
drop trigger fan_out on public.messages;
create trigger fan_out after insert or update of body, edited_at, deleted_at, reactions, pinned_at on public.messages
  for each row execute function private.on_message();

-- ───────────── me
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'active', private.is_active(),
    'rank', private.rank_of(auth.uid()),
    'permissions', (select coalesce(jsonb_agg(p.key), '[]') from public.permissions p where private.has_permission(p.key)),
    'restrictions', (select coalesce(jsonb_agg(jsonb_build_object('type', type, 'reason', reason, 'expires_at', expires_at)), '[]')
      from public.moderation_actions where target_id = auth.uid() and type in ('mute','suspend')
        and lifted_at is null and (expires_at is null or expires_at > now())),
    'warnings', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'reason', reason, 'created_at', created_at) order by created_at desc), '[]')
      from public.moderation_actions where target_id = auth.uid() and type = 'warn' and created_at > now() - interval '30 days'),
    'blocked', (select coalesce(jsonb_agg(blocked_id order by created_at desc), '[]') from public.blocks where blocker_id = auth.uid()),
    'announcement', (select case when private.is_active() and announcement <> '' then jsonb_build_object('text', announcement, 'at', announced_at) end
      from public.community_settings))
$$;

create function public.set_block(p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if not private.is_active() then perform private.fail('forbidden'); end if;
  if p_user = u or not exists (select 1 from public.profiles where id = p_user) then perform private.fail('not_found'); end if;
  perform private.limit_or_fail('block', 60, 3600);
  if p_on then insert into public.blocks (blocker_id, blocked_id) values (u, p_user) on conflict do nothing;
  else delete from public.blocks where blocker_id = u and blocked_id = p_user; end if;
  perform private.notify(u, 'access', '{}');  -- my other tabs; the other person isn't told
end $$;

-- ───────────── conversations
drop function public.list_conversations();
create function public.list_conversations() returns table (
  id uuid, kind text, name text, description text, image_path text, members_can_invite boolean,
  my_role text, last_read_id bigint, last_message_at timestamptz, last_message jsonb, unread int, member_ids uuid[],
  pinned boolean, muted boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.kind, c.name, c.description, c.image_path, c.members_can_invite, me.role, me.last_read_id,
    c.last_message_at,
    (select to_jsonb(m) from public.messages m where m.id = c.last_message_id),
    (select count(*)::int from (select 1 from public.messages m
      where m.conversation_id = c.id and m.id > me.last_read_id and m.sender_id is distinct from auth.uid()
        and m.deleted_at is null and m.kind = 'text' limit 100) x),
    (select array_agg(cm.user_id order by cm.joined_at) from public.conversation_members cm where cm.conversation_id = c.id),
    coalesce(p.pinned, false), coalesce(p.muted, false)
  from public.conversation_members me join public.conversations c on c.id = me.conversation_id
    left join public.conversation_prefs p on p.conversation_id = me.conversation_id and p.user_id = me.user_id
  where me.user_id = auth.uid() and private.is_active()
    and (c.kind = 'group' or c.last_message_id is not null or c.created_by = auth.uid())
  order by coalesce(p.pinned, false) desc, c.last_message_at desc limit 200
$$;

create function public.set_conversation_prefs(p_conversation uuid, p_pinned boolean, p_muted boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_conversation(p_conversation) then perform private.fail('not_found'); end if;
  perform private.limit_or_fail('prefs', 60, 60);
  insert into public.conversation_prefs (conversation_id, user_id, pinned, muted)
    values (p_conversation, auth.uid(), coalesce(p_pinned, false), coalesce(p_muted, false))
    on conflict (conversation_id, user_id) do update set pinned = excluded.pinned, muted = excluded.muted;
  perform private.notify(auth.uid(), 'conversation', jsonb_build_object('id', p_conversation));
end $$;

create or replace function public.start_direct(p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_sender(); k text; c uuid;
begin
  if p_user = u or not exists (select 1 from public.profiles where id = p_user) then perform private.fail('not_found'); end if;
  k := least(u, p_user)::text || ':' || greatest(u, p_user)::text;
  select id into c from public.conversations where dm_key = k;
  if c is not null then return c; end if;
  if private.blocked_between(u, p_user) then perform private.fail('blocked'); end if;
  perform private.limit_or_fail('dm', 20, 3600);
  insert into public.conversations (kind, dm_key, created_by) values ('direct', k, u)
    on conflict (dm_key) do nothing returning id into c;
  if c is null then select id into c from public.conversations where dm_key = k; return c; end if;
  insert into public.conversation_members (conversation_id, user_id) values (c, u), (c, p_user);
  return c;
end $$;

-- ───────────── messages
-- The photo is uploaded first; p_image is {"path", "width", "height"} of that file.
drop function public.send_message(uuid, text, uuid, bigint);
create function public.send_message(p_conversation uuid, p_body text, p_nonce uuid, p_reply_to bigint default null, p_image jsonb default null)
returns public.messages
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_sender(); b text := btrim(p_body, E' \t\r\n'); m public.messages; per_minute int;
  img text := p_image ->> 'path'; w int; h int;
begin
  if not private.in_conversation(p_conversation) then perform private.fail('not_found'); end if;
  if b is null or char_length(b) > 4000 or (b = '' and img is null) then perform private.fail('invalid_body'); end if;
  select * into m from public.messages where sender_id = u and nonce = p_nonce;
  if found then return m; end if;  -- a retry of something already delivered
  perform private.require_writer(p_conversation);
  if img is not null then
    if coalesce(p_image ->> 'width', '') !~ '^[1-9][0-9]{0,3}$' or coalesce(p_image ->> 'height', '') !~ '^[1-9][0-9]{0,3}$'
       or starts_with(img, p_conversation::text || '/' || u::text || '/') is not true
       or not exists (select 1 from storage.objects where bucket_id = 'message-images' and name = img)
       or exists (select 1 from public.messages where image_path = img) then
      perform private.fail('invalid');
    end if;
    w := least((p_image ->> 'width')::int, 4096); h := least((p_image ->> 'height')::int, 4096);
  end if;
  select messages_per_minute into per_minute from public.community_settings;
  perform private.limit_or_fail('burst', 10, 8);
  perform private.limit_or_fail('minute', per_minute, 60);
  if char_length(b) > 3 and (select count(*) from public.messages where sender_id = u and body = b
      and created_at > now() - interval '60 seconds') >= 3 then
    perform private.fail('duplicate');
  end if;
  if p_reply_to is not null and not exists (select 1 from public.messages
      where id = p_reply_to and conversation_id = p_conversation and kind = 'text') then
    perform private.fail('not_found');
  end if;
  insert into public.messages (conversation_id, sender_id, body, reply_to_id, nonce, image_path, image_width, image_height)
    values (p_conversation, u, b, p_reply_to, p_nonce, img, w, h)
    on conflict (sender_id, nonce) do nothing returning * into m;
  if m.id is null then  -- the same retry won the race in a parallel request
    select * into m from public.messages where sender_id = u and nonce = p_nonce;
    return m;
  end if;
  update public.conversation_members set last_read_id = m.id where conversation_id = p_conversation and user_id = u;
  return m;
end $$;

create or replace function public.edit_message(p_message bigint, p_body text) returns public.messages
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_sender(); b text := btrim(p_body, E' \t\r\n'); m public.messages;
begin
  if b is null or char_length(b) > 4000 then perform private.fail('invalid_body'); end if;
  perform private.limit_or_fail('edit', 30, 60);
  select * into m from public.messages where id = p_message and sender_id = u and kind = 'text' and deleted_at is null for update;
  if not found then perform private.fail('not_found'); end if;
  perform private.require_writer(m.conversation_id);
  if b = '' and m.image_path is null then perform private.fail('invalid_body'); end if;
  update public.messages set body = b, edited_at = now() where id = p_message returning * into m;
  return m;
end $$;

/* Pictures only: arrows and symbols, emoji, and the invisible characters that join them. */
create function private.is_emoji(p text) returns boolean
language sql immutable set search_path = '' as $$
  select char_length(p) between 1 and 16 and p ~ '^[\u00A9\u00AE\u200D\u203C\u2049\u20E3\u2122\u2139\u2190-\u2BFF\u3030\u303D\u3297\u3299\uFE0F\U0001F000-\U0001FAFF\U000E0020-\U000E007F]+$'
    and p ~ '[\u00A9\u00AE\u203C\u2049\u2122\u2139\u2190-\u2BFF\u3030\u303D\u3297\u3299\U0001F000-\U0001FAFF]'
$$;

create function public.react(p_message bigint, p_emoji text, p_on boolean) returns public.messages
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); m public.messages;
begin
  p_on := coalesce(p_on, false);
  select * into m from public.messages where id = p_message and kind = 'text' and private.in_conversation(conversation_id);
  if not found then perform private.fail('not_found'); end if;
  perform private.limit_or_fail('react', 80, 60);
  if p_on then
    perform private.require_writer(m.conversation_id);
    if not coalesce(private.is_emoji(p_emoji), false) then perform private.fail('invalid'); end if;
  end if;
  select * into m from public.messages where id = p_message for update;  -- one after another, so none is lost
  if m.deleted_at is not null then perform private.fail('not_found'); end if;
  if not p_on then
    delete from public.message_reactions where message_id = p_message and user_id = u and emoji = p_emoji;
  elsif not exists (select 1 from public.message_reactions where message_id = p_message and user_id = u and emoji = p_emoji) then
    if (select count(*) from public.message_reactions where message_id = p_message and user_id = u) >= 3
       or (jsonb_array_length(m.reactions) >= 12 and not exists (select 1 from public.message_reactions where message_id = p_message and emoji = p_emoji)) then
      perform private.fail('too_many_reactions');
    end if;
    insert into public.message_reactions (message_id, user_id, emoji) values (p_message, u, p_emoji);
  end if;
  select * into m from public.messages where id = p_message;
  return m;
end $$;

-- In a group the people who run it choose what is pinned, between two people either can.
create function public.pin_message(p_message bigint, p_on boolean) returns public.messages
language plpgsql security definer set search_path = '' as $$
declare u uuid; m public.messages;
begin
  p_on := coalesce(p_on, false);
  select * into m from public.messages where id = p_message and kind = 'text' and private.in_conversation(conversation_id);
  if not found then perform private.fail('not_found'); end if;
  u := private.require_writer(m.conversation_id);
  if exists (select 1 from public.conversations where id = m.conversation_id and kind = 'group') and not private.manages_group(m.conversation_id) then
    perform private.fail('forbidden');
  end if;
  perform private.limit_or_fail('pin', 30, 60);
  perform 1 from public.conversations where id = m.conversation_id for update;
  if p_on and (select count(*) from public.messages where conversation_id = m.conversation_id and pinned_at is not null and id <> p_message) >= 30 then
    perform private.fail('too_many_pins');
  end if;
  update public.messages set pinned_at = case when p_on then now() end, pinned_by = case when p_on then u end
    where id = p_message and deleted_at is null and (pinned_at is null) = p_on;
  select * into m from public.messages where id = p_message;
  if m.deleted_at is not null then perform private.fail('not_found'); end if;
  return m;
end $$;

create function public.search_messages(p_query text, p_conversation uuid default null, p_before bigint default null)
returns setof public.messages
language plpgsql security definer set search_path = '' as $$
declare q text := lower(btrim(p_query));
begin
  if not private.is_active() then perform private.fail('forbidden'); end if;
  if q is null or char_length(q) not between 2 and 80 then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('search', 60, 60);
  return query select m.* from public.messages m
    join public.conversation_members me on me.conversation_id = m.conversation_id and me.user_id = auth.uid()
    where (p_conversation is null or m.conversation_id = p_conversation) and (p_before is null or m.id < p_before)
      and m.kind = 'text' and m.deleted_at is null and strpos(lower(m.body), q) > 0
    order by m.id desc limit 30;
end $$;

-- ───────────── how far people have read
create or replace function public.mark_read(p_conversation uuid, p_message bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not private.is_active() then return; end if;
  update public.conversation_members cm set last_read_id = greatest(cm.last_read_id, least(p_message, coalesce(c.last_message_id, 0)))
    from public.conversations c where c.id = cm.conversation_id and cm.conversation_id = p_conversation and cm.user_id = auth.uid()
      and cm.last_read_id < least(p_message, coalesce(c.last_message_id, 0))
    returning cm.last_read_id into v;
  if v is null then return; end if;
  -- Live only in small circles: in a large group one message would set off a storm of these.
  if (select share_reads from public.user_settings where user_id = auth.uid())
     and (select count(*) from public.conversation_members where conversation_id = p_conversation) <= 12 then
    perform private.notify(m.user_id, 'read', jsonb_build_object('id', p_conversation, 'user', auth.uid(), 'upTo', v))
      from public.conversation_members m join public.user_settings s on s.user_id = m.user_id
      where m.conversation_id = p_conversation and m.user_id <> auth.uid() and s.share_reads;
  end if;
end $$;

-- Who shows it, sees it. Whoever keeps it to themselves sees only their own.
create function public.conversation_reads(p_conversation uuid) returns table (user_id uuid, last_read_id bigint)
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.last_read_id from public.conversation_members m join public.user_settings s on s.user_id = m.user_id
  where m.conversation_id = p_conversation and private.in_conversation(p_conversation)
    and (m.user_id = auth.uid() or (s.share_reads and (select share_reads from public.user_settings where user_id = auth.uid())))
$$;

-- ───────────── groups: nobody pulls in someone across a block
create function private.require_reachable(p_users uuid[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from unnest(p_users) x where private.blocked_between(x, auth.uid())) then perform private.fail('blocked'); end if;
end $$;
create or replace function public.create_group(p_name text, p_description text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_sender(); c uuid;
begin
  perform private.require('groups.create');
  if char_length(btrim(coalesce(p_name,''))) not between 1 and 60 or char_length(coalesce(p_description,'')) > 280 then
    perform private.fail('invalid_group');
  end if;
  perform private.require_reachable(p_members);
  perform private.limit_or_fail('group', 10, 3600);
  insert into public.conversations (kind, name, description, created_by)
    values ('group', btrim(p_name), btrim(coalesce(p_description,'')), u) returning id into c;
  insert into public.conversation_members (conversation_id, user_id, role) values (c, u, 'owner');
  perform private.add_members(c, p_members);
  perform private.say(c, 'created the group');
  return c;
end $$;
create or replace function public.add_group_members(p_conversation uuid, p_members uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare names text; n int;
begin
  perform private.require_sender();
  if not (private.manages_group(p_conversation) or (private.in_conversation(p_conversation) and exists (
      select 1 from public.conversations where id = p_conversation and kind = 'group' and members_can_invite))) then
    perform private.fail('forbidden');
  end if;
  perform private.require_reachable(p_members);
  perform private.limit_or_fail('group_add', 30, 600);
  select string_agg(p.display_name, ', ') into names from public.profiles p where p.id = any(p_members)
    and not exists (select 1 from public.conversation_members m where m.conversation_id = p_conversation and m.user_id = p.id);
  n := private.add_members(p_conversation, p_members);
  if n > 0 then
    perform private.say(p_conversation, 'added ' || left(names, 3000));
    perform private.tell_members(p_conversation);
  end if;
end $$;

-- ───────────── reports carry the photo too
create or replace function public.submit_report(p_category text, p_details text, p_message bigint default null, p_user uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.messages; t uuid := p_user;
begin
  if not private.is_active() then perform private.fail('forbidden'); end if;
  perform private.limit_or_fail('report', 10, 3600);
  if p_message is not null then
    select * into m from public.messages where id = p_message and kind = 'text' and private.in_conversation(conversation_id);
    if not found or m.deleted_at is not null then perform private.fail('not_found'); end if;
    t := m.sender_id;
  end if;
  if t is null or t = auth.uid() or not exists (select 1 from public.profiles where id = t) then perform private.fail('not_found'); end if;
  insert into public.reports (reporter_id, target_id, message_id, message_snapshot, image_path, category, details)
    values (auth.uid(), t, m.id, m.body, m.image_path, p_category, btrim(coalesce(p_details,'')));
exception when unique_violation then perform private.fail('already_reported');
end $$;

-- ───────────── control room
create function public.set_announcement(p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare t text := btrim(coalesce(p_text, ''));
begin
  perform private.require('settings.manage');
  if char_length(t) > 280 then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('announce', 20, 3600);
  update public.community_settings set announcement = t, announced_at = case when t <> '' then now() end where id;
  perform private.log(case when t = '' then 'announcement.clear' else 'announcement.set' end, 'settings', null, jsonb_build_object('text', t));
  perform private.notify(id, 'access', '{}') from public.profiles;
end $$;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require('users.read');
  return jsonb_build_object(
    'members', (select count(*) from public.profiles),
    'joined_week', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'writers_week', (select count(distinct sender_id) from public.messages where kind = 'text' and created_at > now() - interval '7 days'),
    'groups', (select count(*) from public.conversations where kind = 'group'),
    'messages_day', (select count(*) from public.messages where kind = 'text' and created_at > now() - interval '1 day'),
    'open_reports', (select count(*) from public.reports where status = 'open'),
    'restricted', (select count(distinct target_id) from public.moderation_actions where type in ('mute','suspend')
       and lifted_at is null and (expires_at is null or expires_at > now())),
    'active_invitations', (select count(*) from public.invitations where revoked_at is null and use_count < max_uses
       and (expires_at is null or expires_at > now())),
    'database_bytes', pg_database_size(current_database()),
    'storage_bytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects),
    'daily', (select jsonb_agg(jsonb_build_object('day', d::date, 'count', (select count(*) from public.messages m
        where m.kind = 'text' and m.created_at >= d and m.created_at < d + interval '1 day')) order by d)
      from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d));
end $$;

drop function public.admin_members(text, int, int);
create function public.admin_members(p_search text default '', p_limit int default 30, p_offset int default 0, p_filter text default 'all')
returns table (id uuid, username text, display_name text, avatar_path text, aura text, aura_form text, created_at timestamptz,
  last_sign_in_at timestamptz, role_ids uuid[], restrictions jsonb, total bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require('users.read');
  return query select p.id, p.username, p.display_name, p.avatar_path, p.aura, p.aura_form, p.created_at, u.last_sign_in_at,
    (select array_agg(ur.role_id) from public.user_roles ur where ur.user_id = p.id),
    (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'type', a.type, 'reason', a.reason, 'expires_at', a.expires_at)), '[]')
      from public.moderation_actions a where a.target_id = p.id and a.type in ('mute','suspend') and a.lifted_at is null
        and (a.expires_at is null or a.expires_at > now())),
    count(*) over ()
  from public.profiles p join auth.users u on u.id = p.id
  where (coalesce(p_search,'') = '' or strpos(p.username, lower(p_search)) > 0 or strpos(lower(p.display_name), lower(p_search)) > 0)
    and case p_filter
      when 'team' then private.rank_of(p.id) >= 40
      when 'new' then p.created_at > now() - interval '7 days'
      when 'restricted' then private.is_restricted(p.id, 'mute') or private.is_restricted(p.id, 'suspend')
      else true end
  order by p.created_at desc limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;

-- ───────────── photos: <conversation>/<sender>/<name>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('message-images', 'message-images', false, 1048576, array['image/webp','image/jpeg']);

create or replace function private.upload_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 20 from storage.objects
  where owner_id = auth.uid()::text and bucket_id <> 'message-images' and created_at > now() - interval '1 day'
$$;
create function private.can_add_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((storage.foldername(p_name))[2] = auth.uid()::text and private.has_permission('chat.send')
    and not private.is_restricted(auth.uid(), 'mute')
    and private.in_conversation(private.as_uuid((storage.foldername(p_name))[1]))
    and not private.is_quiet(private.as_uuid((storage.foldername(p_name))[1]))
    and (select count(*) < 40 from storage.objects where owner_id = auth.uid()::text and bucket_id = 'message-images'
      and created_at > now() - interval '1 day'), false)
$$;
-- A photo is seen through its message: when that is deleted, the file is out of reach at once.
create function private.can_see_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and (
    (storage.foldername(p_name))[2] = auth.uid()::text
    or exists (select 1 from public.messages where image_path = p_name and private.in_conversation(conversation_id))
    or (private.has_permission('reports.review') and exists (select 1 from public.reports
      where image_path = p_name and target_id is distinct from auth.uid())))
$$;
-- Never while a message shows it or a report about it is open.
create function private.can_drop_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and not exists (select 1 from public.messages where image_path = p_name)
    and not exists (select 1 from public.reports where image_path = p_name and status = 'open')
    and ((storage.foldername(p_name))[2] = auth.uid()::text
      or (private.has_permission('reports.review') and exists (select 1 from public.reports where image_path = p_name)))
$$;
create policy "send photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'message-images' and private.can_add_photo(name));
create policy "see photos" on storage.objects for select to authenticated
  using (bucket_id = 'message-images' and private.can_see_photo(name));
create policy "drop photos" on storage.objects for delete to authenticated
  using (bucket_id = 'message-images' and private.can_drop_photo(name));

-- ───────────── who may call what
revoke execute on all functions in schema private from public, anon;
grant execute on function private.can_add_photo(text), private.can_see_photo(text), private.can_drop_photo(text) to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.list_conversations(), public.set_conversation_prefs(uuid, boolean, boolean), public.set_block(uuid, boolean),
  public.send_message(uuid, text, uuid, bigint, jsonb), public.react(bigint, text, boolean), public.pin_message(bigint, boolean),
  public.search_messages(text, uuid, bigint), public.conversation_reads(uuid), public.set_announcement(text),
  public.admin_members(text, int, int, text) to authenticated;
