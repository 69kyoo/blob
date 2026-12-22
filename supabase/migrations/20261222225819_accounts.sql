-- Blob: helpers, registration and row triggers.
-- All functions pin search_path and read the caller from auth.uid(), never from an argument.

-- ───────────── helpers
create function private.fail(p_code text, p_detail text default '') returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = p_code, detail = p_detail;
end $$;

create function private.is_restricted(p_user uuid, p_type text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moderation_actions
    where target_id = p_user and type = p_type and lifted_at is null
      and (expires_at is null or expires_at > now()))
$$;

create function private.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid())
     and not private.is_restricted(auth.uid(), 'suspend')
$$;

create function private.rank_of(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(max(r.rank), -1) from public.user_roles ur
  join public.roles r on r.id = ur.role_id where ur.user_id = p_user
$$;

create function private.has_permission(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and (
    private.rank_of(auth.uid()) = 100
    or exists (select 1 from public.user_roles ur
      join public.role_permissions rp on rp.role_id = ur.role_id
      where ur.user_id = auth.uid() and rp.permission_key = p_key))
$$;

create function private.in_conversation(p_conversation uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and exists (select 1 from public.conversation_members
    where conversation_id = p_conversation and user_id = auth.uid())
$$;

create function private.manages_group(p_conversation uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and exists (select 1 from public.conversation_members m
    join public.conversations c on c.id = m.conversation_id
    where c.id = p_conversation and c.kind = 'group'
      and m.user_id = auth.uid() and m.role in ('owner','admin'))
$$;

create function private.as_uuid(p text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then p::uuid end
$$;

-- user:<id>  personal feed, written only by the database
-- conv:<id>  typing signals between participants
-- presence:community  who is online
create function private.can_use_topic(p_topic text, p_extension text, p_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_topic = 'user:' || auth.uid()::text then not p_write and private.is_active()
    when p_topic = 'presence:community' then p_extension = 'presence' and private.is_active()
    when p_topic like 'conv:%' then p_extension = 'broadcast'
      and private.in_conversation(private.as_uuid(substr(p_topic, 6)))
    else false end
$$;

create function private.upload_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 20 from storage.objects
  where owner_id = auth.uid()::text and created_at > now() - interval '1 day'
$$;

create function private.require(p_key text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.has_permission(p_key) then perform private.fail('forbidden'); end if;
  return auth.uid();
end $$;

create function private.log(p_action text, p_type text, p_target text, p_meta jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (auth.uid(), p_action, p_type, p_target, p_meta)
$$;

-- Fixed-window counter. Returns 0 when allowed, otherwise the seconds left to wait.
-- The upsert locks the row, so parallel requests are counted one after another.
create function private.hit(p_key text, p_limit int, p_seconds int) returns int
language plpgsql security definer set search_path = '' as $$
declare r private.rate_limits; v_now timestamptz := clock_timestamp(); w interval := make_interval(secs => p_seconds);
begin
  if random() < 0.01 then
    delete from private.rate_limits where key in (select key from private.rate_limits
      where window_start < v_now - interval '1 day' limit 500 for update skip locked);
  end if;
  insert into private.rate_limits as t (key, window_start, count) values (p_key, v_now, 1)
  on conflict (key) do update set
    count = case when t.window_start + w <= v_now then 1 else t.count + 1 end,
    window_start = case when t.window_start + w <= v_now then v_now else t.window_start end
  returning * into r;
  if r.count <= p_limit then return 0; end if;
  return greatest(1, ceil(extract(epoch from r.window_start + w - v_now))::int);
end $$;

create function private.limit_or_fail(p_action text, p_limit int, p_seconds int) returns void
language plpgsql security definer set search_path = '' as $$
declare wait int := private.hit(p_action || ':' || auth.uid(), p_limit, p_seconds);
begin
  if wait > 0 then perform private.fail('rate_limited', wait::text); end if;
end $$;

-- ───────────── registration: called only by the auth-gateway Edge Function
create function public.auth_gateway_ok(p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.gateway_secret
    where secret_hash = sha256(convert_to(p_secret, 'UTF8')))
$$;

create function public.auth_begin_login(p_username text, p_ip text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare wait int; v_email text;
begin
  p_username := lower(p_username);  -- one counter per account, however the name is typed
  -- tight per person+address, looser per address and per account, so nobody can lock out someone else easily
  wait := greatest(
    private.hit('login:pair:' || p_username || ':' || p_ip, 6, 300),
    private.hit('login:ip:' || p_ip, 40, 300),
    private.hit('login:user:' || p_username, 60, 900));
  if wait > 0 then return jsonb_build_object('status','rate_limited','retry_after',wait); end if;
  select u.email into v_email from public.profiles p join auth.users u on u.id = p.id
    where p.username = p_username;
  return jsonb_build_object('status','ok','email',v_email);
end $$;

create function public.auth_finish_login(p_user uuid, p_username text, p_ip text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.rate_limits where key = 'login:pair:' || lower(p_username) || ':' || p_ip;
  return jsonb_build_object('suspended', private.is_restricted(p_user, 'suspend'));
end $$;

create function private.normalize_code(p_code text) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(regexp_replace(upper(coalesce(p_code,'')), '[^A-Z0-9]', '', 'g'), 'UTF8'))
$$;

create function public.auth_begin_registration(p_username text, p_code text, p_ip text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare wait int; inv public.invitations; v_email text;
begin
  wait := private.hit('register:ip:' || p_ip, 15, 900);
  if wait > 0 then return jsonb_build_object('status','rate_limited','retry_after',wait); end if;
  if not (select registration_open from public.community_settings) then
    return jsonb_build_object('status','closed');
  end if;
  -- The invitation is checked first: without one you cannot learn which usernames exist.
  select * into inv from public.invitations where code_hash = private.normalize_code(p_code)
    and revoked_at is null and (expires_at is null or expires_at > now()) and use_count < max_uses;
  if not found then return jsonb_build_object('status','invalid_invitation'); end if;
  if p_username !~ '^[a-z0-9_]{3,20}$' then return jsonb_build_object('status','invalid_username'); end if;
  if exists (select 1 from public.profiles where username = p_username) then
    return jsonb_build_object('status','username_taken');
  end if;
  delete from private.registration_tickets where created_at < now() - interval '10 minutes';
  v_email := gen_random_uuid() || '@members.blob.invalid';
  insert into private.registration_tickets (email, username, invitation_id) values (v_email, p_username, inv.id);
  return jsonb_build_object('status','ok','email',v_email);
end $$;

create function private.guard_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from private.registration_tickets where email = new.email
        and created_at > now() - interval '10 minutes') then
      raise exception 'blob_invitation_required';
    end if;
  elsif new.email is distinct from old.email
     or (coalesce(new.email_change,'') <> '' and new.email_change is distinct from old.email_change)
     or (coalesce(new.phone_change,'') <> '' and new.phone_change is distinct from old.phone_change) then
    raise exception 'blob_identity_is_fixed';
  end if;
  return new;
end $$;

-- Runs in the same transaction that creates the account: if the invitation was used up
-- in the meantime, or the name was taken, the account is rolled back with it.
create function private.complete_registration() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t private.registration_tickets; inv public.invitations;
begin
  delete from private.registration_tickets where email = new.email returning * into t;
  update public.invitations set use_count = use_count + 1
    where id = t.invitation_id and revoked_at is null
      and (expires_at is null or expires_at > now()) and use_count < max_uses
    returning * into inv;
  if inv.id is null then raise exception 'blob_invitation_spent'; end if;
  insert into public.profiles (id, username, display_name) values (new.id, t.username, t.username);
  insert into public.user_settings (user_id) values (new.id);
  insert into public.user_roles (user_id, role_id) select new.id, id from public.roles where key = 'user';
  if inv.grants_role_id is not null then
    insert into public.user_roles (user_id, role_id) values (new.id, inv.grants_role_id) on conflict do nothing;
  end if;
  insert into public.invitation_redemptions (user_id, invitation_id) values (new.id, inv.id);
  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (new.id, 'invitation.redeem', 'invitation', inv.id::text, jsonb_build_object('username', t.username));
  return null;
end $$;

create trigger blob_guard_auth_user before insert or update on auth.users
  for each row execute function private.guard_auth_user();
create trigger blob_complete_registration after insert on auth.users
  for each row execute function private.complete_registration();

create function private.new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; b bytea := extensions.gen_random_bytes(16); s text := '';
begin
  for i in 0..15 loop
    if i > 0 and i % 4 = 0 then s := s || '-'; end if;
    s := s || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return s;
end $$;

-- Run once from the SQL editor. Refuses as soon as an owner exists.
create function private.bootstrap_owner_invitation() returns text
language plpgsql security definer set search_path = '' as $$
declare c text := private.new_code(); r uuid;
begin
  select id into r from public.roles where key = 'owner';
  if exists (select 1 from public.user_roles where role_id = r) then raise exception 'Blob already has an owner'; end if;
  update public.invitations set revoked_at = now() where grants_role_id = r and revoked_at is null;
  insert into public.invitations (code_hash, code_hint, note, grants_role_id, expires_at)
    values (private.normalize_code(c), right(c, 4), 'Founding owner', r, now() + interval '7 days');
  return c;
end $$;

-- ───────────── row triggers
create function private.touch_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.display_name := btrim(new.display_name);
  if new.aura is distinct from old.aura and new.aura in ('prism','eclipse')
     and auth.uid() is not null and not private.has_permission('vip.auras') then
    perform private.fail('vip_only');
  end if;
  return new;
end $$;
create trigger touch before update on public.profiles for each row execute function private.touch_profile();

create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger touch before update on public.user_settings for each row execute function private.touch();
create trigger touch before update on public.community_settings for each row execute function private.touch();

-- Deferred so ownership can be handed over inside one transaction.
create function private.keep_an_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.roles where id = old.role_id and key = 'owner')
     and not exists (select 1 from public.user_roles where role_id = old.role_id) then
    raise exception 'last_owner';
  end if;
  return null;
end $$;
create constraint trigger keep_an_owner after delete or update on public.user_roles
  deferrable initially deferred for each row execute function private.keep_an_owner();

create function private.notify(p_user uuid, p_event text, p_payload jsonb) returns void
language sql security definer set search_path = '' as $$
  select realtime.send(p_payload, p_event, 'user:' || p_user::text, true)
$$;

create function private.on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.conversations set last_message_id = greatest(last_message_id, new.id), last_message_at = new.created_at where id = new.conversation_id;
  end if;
  perform private.notify(m.user_id, 'message', jsonb_build_object('op', lower(tg_op), 'message', to_jsonb(new)))
    from public.conversation_members m where m.conversation_id = new.conversation_id;
  return null;
end $$;
create trigger fan_out after insert or update of body, edited_at, deleted_at on public.messages
  for each row execute function private.on_message();

create function private.on_access_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  if tg_table_name = 'user_roles' then u := coalesce(new.user_id, old.user_id); else u := new.target_id; end if;
  perform private.notify(u, 'access', '{}');
  return null;
end $$;
create trigger tell_member after insert or delete on public.user_roles for each row execute function private.on_access_change();
create trigger tell_member after insert or update on public.moderation_actions for each row execute function private.on_access_change();
