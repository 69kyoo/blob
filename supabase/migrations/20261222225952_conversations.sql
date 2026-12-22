-- Blob: conversations, messages and groups.

-- ───────────── me
create function public.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'active', private.is_active(),
    'rank', private.rank_of(auth.uid()),
    'permissions', (select coalesce(jsonb_agg(p.key), '[]') from public.permissions p where private.has_permission(p.key)),
    'restrictions', (select coalesce(jsonb_agg(jsonb_build_object('type', type, 'reason', reason, 'expires_at', expires_at)), '[]')
      from public.moderation_actions where target_id = auth.uid() and type in ('mute','suspend')
        and lifted_at is null and (expires_at is null or expires_at > now())),
    'warnings', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'reason', reason, 'created_at', created_at) order by created_at desc), '[]')
      from public.moderation_actions where target_id = auth.uid() and type = 'warn' and created_at > now() - interval '30 days'))
$$;

-- ───────────── conversations
create function public.list_conversations() returns table (
  id uuid, kind text, name text, description text, image_path text, members_can_invite boolean,
  my_role text, last_read_id bigint, last_message_at timestamptz, last_message jsonb, unread int, member_ids uuid[])
language sql stable security definer set search_path = '' as $$
  select c.id, c.kind, c.name, c.description, c.image_path, c.members_can_invite, me.role, me.last_read_id,
    c.last_message_at,
    (select to_jsonb(m) from public.messages m where m.id = c.last_message_id),
    (select count(*)::int from (select 1 from public.messages m
      where m.conversation_id = c.id and m.id > me.last_read_id and m.sender_id is distinct from auth.uid()
        and m.deleted_at is null and m.kind = 'text' limit 100) x),
    (select array_agg(cm.user_id order by cm.joined_at) from public.conversation_members cm where cm.conversation_id = c.id)
  from public.conversation_members me join public.conversations c on c.id = me.conversation_id
  where me.user_id = auth.uid() and private.is_active()
    and (c.kind = 'group' or c.last_message_id is not null or c.created_by = auth.uid())
  order by c.last_message_at desc limit 200
$$;

create function private.require_sender() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.require('chat.send');
begin
  if private.is_restricted(u, 'mute') then perform private.fail('muted'); end if;
  return u;
end $$;

create function public.start_direct(p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_sender(); k text; c uuid;
begin
  if p_user = u or not exists (select 1 from public.profiles where id = p_user) then perform private.fail('not_found'); end if;
  k := least(u, p_user)::text || ':' || greatest(u, p_user)::text;
  select id into c from public.conversations where dm_key = k;
  if c is not null then return c; end if;
  perform private.limit_or_fail('dm', 20, 3600);
  insert into public.conversations (kind, dm_key, created_by) values ('direct', k, u)
    on conflict (dm_key) do nothing returning id into c;
  if c is null then select id into c from public.conversations where dm_key = k; return c; end if;
  insert into public.conversation_members (conversation_id, user_id) values (c, u), (c, p_user);
  return c;
end $$;

create function public.send_message(p_conversation uuid, p_body text, p_nonce uuid, p_reply_to bigint default null)
returns public.messages
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_sender(); b text := btrim(p_body, E' \t\r\n'); m public.messages; per_minute int;
begin
  if not private.in_conversation(p_conversation) then perform private.fail('not_found'); end if;
  if b is null or char_length(b) not between 1 and 4000 then perform private.fail('invalid_body'); end if;
  select * into m from public.messages where sender_id = u and nonce = p_nonce;
  if found then return m; end if;  -- a retry of something already delivered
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
  insert into public.messages (conversation_id, sender_id, body, reply_to_id, nonce)
    values (p_conversation, u, b, p_reply_to, p_nonce)
    on conflict (sender_id, nonce) do nothing returning * into m;
  if m.id is null then  -- the same retry won the race in a parallel request
    select * into m from public.messages where sender_id = u and nonce = p_nonce;
    return m;
  end if;
  update public.conversation_members set last_read_id = m.id where conversation_id = p_conversation and user_id = u;
  return m;
end $$;

create function public.edit_message(p_message bigint, p_body text) returns public.messages
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_sender(); b text := btrim(p_body, E' \t\r\n'); m public.messages;
begin
  if b is null or char_length(b) not between 1 and 4000 then perform private.fail('invalid_body'); end if;
  perform private.limit_or_fail('edit', 30, 60);
  update public.messages set body = b, edited_at = now()
    where id = p_message and sender_id = u and kind = 'text' and deleted_at is null and private.in_conversation(conversation_id)
    returning * into m;
  if not found then perform private.fail('not_found'); end if;
  return m;
end $$;

-- The text is erased, not hidden.
create function public.delete_message(p_message bigint) returns public.messages
language plpgsql security definer set search_path = '' as $$
declare m public.messages;
begin
  update public.messages set body = '', deleted_at = now(), edited_at = null
    where id = p_message and sender_id = auth.uid() and kind = 'text' and deleted_at is null and private.in_conversation(conversation_id)
    returning * into m;
  if not found then perform private.fail('not_found'); end if;
  return m;
end $$;

create function public.mark_read(p_conversation uuid, p_message bigint) returns void
language sql security definer set search_path = '' as $$
  update public.conversation_members cm set last_read_id = greatest(cm.last_read_id, least(p_message, coalesce(c.last_message_id, 0)))
  from public.conversations c where c.id = cm.conversation_id
    and cm.conversation_id = p_conversation and cm.user_id = auth.uid() and cm.last_read_id < p_message
    and private.is_active()
$$;

-- ───────────── groups
create function private.say(p_conversation uuid, p_body text) returns void
language sql security definer set search_path = '' as $$
  insert into public.messages (conversation_id, sender_id, kind, body) values (p_conversation, auth.uid(), 'system', p_body)
$$;

create function private.tell_members(p_conversation uuid) returns void
language sql security definer set search_path = '' as $$
  select private.notify(user_id, 'conversation', jsonb_build_object('id', p_conversation))
  from public.conversation_members where conversation_id = p_conversation
$$;

create function private.add_members(p_conversation uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare n int; cap int;
begin
  perform 1 from public.conversations where id = p_conversation for update;
  insert into public.conversation_members (conversation_id, user_id, last_read_id)
    select p_conversation, p.id, coalesce((select last_message_id from public.conversations where id = p_conversation), 0)
    from public.profiles p where p.id = any(p_users) on conflict do nothing;
  get diagnostics n = row_count;
  select max_group_size into cap from public.community_settings;
  if (select count(*) from public.conversation_members where conversation_id = p_conversation) > cap then
    perform private.fail('group_full', cap::text);
  end if;
  return n;
end $$;

create function public.create_group(p_name text, p_description text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_sender(); c uuid;
begin
  perform private.require('groups.create');
  if char_length(btrim(coalesce(p_name,''))) not between 1 and 60 or char_length(coalesce(p_description,'')) > 280 then
    perform private.fail('invalid_group');
  end if;
  perform private.limit_or_fail('group', 10, 3600);
  insert into public.conversations (kind, name, description, created_by)
    values ('group', btrim(p_name), btrim(coalesce(p_description,'')), u) returning id into c;
  insert into public.conversation_members (conversation_id, user_id, role) values (c, u, 'owner');
  perform private.add_members(c, p_members);
  perform private.say(c, 'created the group');
  return c;
end $$;

create function public.update_group(p_conversation uuid, p_name text, p_description text, p_image_path text, p_members_can_invite boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare old_name text;
begin
  if not private.manages_group(p_conversation) then perform private.fail('forbidden'); end if;
  perform private.require_sender();  -- a rename posts text into the conversation, so a mute covers it
  if char_length(btrim(coalesce(p_name,''))) not between 1 and 60 or char_length(coalesce(p_description,'')) > 280 then
    perform private.fail('invalid_group');
  end if;
  perform private.limit_or_fail('group_edit', 20, 600);
  select name into old_name from public.conversations where id = p_conversation;
  update public.conversations set name = btrim(p_name), description = btrim(coalesce(p_description,'')),
    image_path = p_image_path, members_can_invite = coalesce(p_members_can_invite, false) where id = p_conversation;
  if old_name <> btrim(p_name) then perform private.say(p_conversation, 'renamed the group to ' || btrim(p_name)); end if;
  perform private.tell_members(p_conversation);
end $$;

create function public.add_group_members(p_conversation uuid, p_members uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare names text; n int;
begin
  perform private.require_sender();
  if not (private.manages_group(p_conversation) or (private.in_conversation(p_conversation) and exists (
      select 1 from public.conversations where id = p_conversation and kind = 'group' and members_can_invite))) then
    perform private.fail('forbidden');
  end if;
  perform private.limit_or_fail('group_add', 30, 600);
  select string_agg(p.display_name, ', ') into names from public.profiles p where p.id = any(p_members)
    and not exists (select 1 from public.conversation_members m where m.conversation_id = p_conversation and m.user_id = p.id);
  n := private.add_members(p_conversation, p_members);
  if n > 0 then
    perform private.say(p_conversation, 'added ' || left(names, 3000));
    perform private.tell_members(p_conversation);
  end if;
end $$;

create function private.group_role(p_conversation uuid, p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.conversation_members m join public.conversations c on c.id = m.conversation_id
  where c.id = p_conversation and c.kind = 'group' and m.user_id = p_user
$$;

create function public.remove_group_member(p_conversation uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare mine text := private.group_role(p_conversation, auth.uid()); theirs text := private.group_role(p_conversation, p_user); n text;
begin
  if not private.manages_group(p_conversation) or p_user = auth.uid() or theirs is null
     or theirs = 'owner' or (theirs = 'admin' and mine <> 'owner') then
    perform private.fail('forbidden');
  end if;
  select display_name into n from public.profiles where id = p_user;
  delete from public.conversation_members where conversation_id = p_conversation and user_id = p_user;
  perform private.say(p_conversation, 'removed ' || n);
  perform private.notify(p_user, 'conversation', jsonb_build_object('id', p_conversation, 'removed', true));
  perform private.tell_members(p_conversation);
end $$;

create function public.set_group_role(p_conversation uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_active() or private.group_role(p_conversation, auth.uid()) is distinct from 'owner'
     or p_user = auth.uid() or p_role not in ('admin','member') then
    perform private.fail('forbidden');
  end if;
  update public.conversation_members set role = p_role where conversation_id = p_conversation and user_id = p_user;
  if not found then perform private.fail('not_found'); end if;
  perform private.tell_members(p_conversation);
end $$;

create function public.leave_group(p_conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare mine text;
begin
  perform 1 from public.conversations where id = p_conversation for update;
  mine := private.group_role(p_conversation, auth.uid());
  if mine is null or not private.is_active() then perform private.fail('not_found'); end if;
  delete from public.conversation_members where conversation_id = p_conversation and user_id = auth.uid();
  if not exists (select 1 from public.conversation_members where conversation_id = p_conversation) then
    delete from public.conversations where id = p_conversation;
    return;
  end if;
  if mine = 'owner' then
    update public.conversation_members set role = 'owner' where conversation_id = p_conversation and user_id = (
      select user_id from public.conversation_members where conversation_id = p_conversation
      order by (role = 'admin') desc, joined_at limit 1);
  end if;
  perform private.say(p_conversation, 'left');
  perform private.tell_members(p_conversation);
end $$;
