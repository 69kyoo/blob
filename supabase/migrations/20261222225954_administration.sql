-- Blob: reports, moderation, invitations, roles and settings.

-- ───────────── reports & moderation
create function public.submit_report(p_category text, p_details text, p_message bigint default null, p_user uuid default null)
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
  insert into public.reports (reporter_id, target_id, message_id, message_snapshot, category, details)
    values (auth.uid(), t, m.id, m.body, p_category, btrim(coalesce(p_details,'')));
exception when unique_violation then perform private.fail('already_reported');
end $$;

create function public.resolve_report(p_report uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('reports.review');
begin
  if p_status not in ('resolved','dismissed') then perform private.fail('invalid'); end if;
  if exists (select 1 from public.reports where id = p_report and target_id = u) then perform private.fail('forbidden'); end if;
  update public.reports set status = p_status, resolution_note = coalesce(p_note,''), handled_by = u, handled_at = now()
    where id = p_report and status = 'open';
  if not found then perform private.fail('not_found'); end if;
  perform private.log('report.' || p_status, 'report', p_report::text);
end $$;

create function private.require_outranks(p_user uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_user = auth.uid() or not exists (select 1 from public.profiles where id = p_user)
     or private.rank_of(p_user) >= private.rank_of(auth.uid()) then
    perform private.fail('outranked');
  end if;
end $$;

create function public.moderate_user(p_user uuid, p_type text, p_reason text, p_minutes int default null, p_report uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('moderation.restrict');
begin
  perform private.require_outranks(p_user);
  if p_type not in ('warn','mute','suspend') or p_minutes <= 0 or p_minutes > 525600 or btrim(coalesce(p_reason,'')) = '' then
    perform private.fail('invalid');
  end if;
  if p_type <> 'warn' then
    update public.moderation_actions set lifted_at = now(), lifted_by = u
      where target_id = p_user and type = p_type and lifted_at is null and (expires_at is null or expires_at > now());
  end if;
  insert into public.moderation_actions (target_id, actor_id, type, reason, report_id, expires_at)
    values (p_user, u, p_type, btrim(p_reason), p_report, now() + make_interval(mins => p_minutes));
  perform private.log('member.' || p_type, 'user', p_user::text, jsonb_build_object('reason', p_reason, 'minutes', p_minutes));
end $$;

create function public.lift_moderation(p_action uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('moderation.restrict'); t uuid;
begin
  select target_id into t from public.moderation_actions where id = p_action and lifted_at is null and type in ('mute','suspend');
  if t is null then perform private.fail('not_found'); end if;
  perform private.require_outranks(t);
  update public.moderation_actions set lifted_at = now(), lifted_by = u where id = p_action;
  perform private.log('member.restriction_lifted', 'user', t::text);
end $$;

create function public.remove_reported_message(p_report uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('moderation.remove'); r public.reports;
begin
  select * into r from public.reports where id = p_report and message_id is not null;
  if not found then perform private.fail('not_found'); end if;
  perform private.require_outranks(r.target_id);
  update public.messages set body = '', deleted_at = now(), edited_at = null where id = r.message_id and deleted_at is null;
  if not found then perform private.fail('not_found'); end if;
  insert into public.moderation_actions (target_id, actor_id, type, reason, report_id)
    values (r.target_id, u, 'remove_message', coalesce(nullif(btrim(p_reason),''), r.category), p_report);
  perform private.log('message.remove', 'message', r.message_id::text, jsonb_build_object('report', p_report));
end $$;

-- ───────────── administration
create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require('users.read');
  return jsonb_build_object(
    'members', (select count(*) from public.profiles),
    'joined_week', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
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

create function public.admin_members(p_search text default '', p_limit int default 30, p_offset int default 0)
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
  where coalesce(p_search,'') = '' or strpos(p.username, lower(p_search)) > 0 or strpos(lower(p.display_name), lower(p_search)) > 0
  order by p.created_at desc limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;

create function public.create_invitation(p_note text, p_max_uses int, p_expires_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('invitations.manage'); c text := private.new_code(); i uuid;
begin
  if p_max_uses is null or p_max_uses not between 1 and 500 or p_expires_at <= now() or char_length(coalesce(p_note,'')) > 120 then
    perform private.fail('invalid');
  end if;
  perform private.limit_or_fail('invite', 60, 3600);
  insert into public.invitations (code_hash, code_hint, note, max_uses, expires_at, created_by)
    values (private.normalize_code(c), right(c, 4), btrim(coalesce(p_note,'')), p_max_uses, p_expires_at, u) returning id into i;
  perform private.log('invitation.create', 'invitation', i::text, jsonb_build_object('max_uses', p_max_uses, 'expires_at', p_expires_at));
  return jsonb_build_object('id', i, 'code', c);  -- the only time the code exists in readable form
end $$;

create function public.revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('invitations.manage');
begin
  update public.invitations set revoked_at = now(), revoked_by = u where id = p_invitation and revoked_at is null;
  if not found then perform private.fail('not_found'); end if;
  perform private.log('invitation.revoke', 'invitation', p_invitation::text);
end $$;

-- You can only hand out what you hold: the role must rank below you, and so must
-- the member, and every permission in the role must be one you have.
create function public.set_member_role(p_user uuid, p_role uuid, p_granted boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('roles.assign'); r public.roles;
begin
  select * into r from public.roles where id = p_role for share;
  if not found then perform private.fail('not_found'); end if;
  perform private.require_outranks(p_user);
  if r.key = 'user' or r.rank >= private.rank_of(u) or exists (select 1 from public.role_permissions
      where role_id = p_role and not private.has_permission(permission_key)) then
    perform private.fail('outranked');
  end if;
  if p_granted then
    insert into public.user_roles (user_id, role_id, granted_by) values (p_user, p_role, u) on conflict do nothing;
  else
    delete from public.user_roles where user_id = p_user and role_id = p_role;
  end if;
  perform private.log(case when p_granted then 'role.grant' else 'role.remove' end, 'user', p_user::text, jsonb_build_object('role', r.name));
end $$;

create function public.transfer_ownership(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('owner.settings'); o uuid; a uuid;
begin
  select id into o from public.roles where key = 'owner'; select id into a from public.roles where key = 'admin';
  if private.rank_of(u) <> 100 then perform private.fail('forbidden'); end if;
  perform private.require_outranks(p_user);
  if private.is_restricted(p_user, 'suspend') then perform private.fail('invalid'); end if;
  -- giving it up first locks the row: two parallel transfers cannot leave two owners
  delete from public.user_roles where user_id = u and role_id = o;
  if not found then perform private.fail('forbidden'); end if;
  insert into public.user_roles (user_id, role_id, granted_by) values (p_user, o, u);
  insert into public.user_roles (user_id, role_id, granted_by) values (u, a, u) on conflict do nothing;
  perform private.log('ownership.transfer', 'user', p_user::text);
end $$;

create function private.require_role_control(p_role uuid) returns public.roles
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('roles.manage'); r public.roles;
begin
  select * into r from public.roles where id = p_role for update;
  if not found then perform private.fail('not_found'); end if;
  if private.rank_of(u) < 80 or r.rank >= private.rank_of(u) then perform private.fail('outranked'); end if;
  return r;
end $$;

create function public.create_role(p_name text, p_rank int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('roles.manage'); i uuid; k text;
begin
  -- role creation belongs to Admin and Owner, whatever permissions a custom role carries
  if private.rank_of(u) < 80 or p_rank is null or p_rank < 1 or p_rank >= private.rank_of(u) then perform private.fail('outranked'); end if;
  if char_length(btrim(coalesce(p_name,''))) not between 2 and 32 then perform private.fail('invalid'); end if;
  k := 'r_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  insert into public.roles (key, name, rank) values (k, btrim(p_name), p_rank) returning id into i;
  perform private.log('role.create', 'role', i::text, jsonb_build_object('name', p_name, 'rank', p_rank));
  return i;
end $$;

create function public.delete_role(p_role uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.roles := private.require_role_control(p_role);
begin
  if r.is_system then perform private.fail('system_role'); end if;
  delete from public.roles where id = p_role;
  perform private.log('role.delete', 'role', p_role::text, jsonb_build_object('name', r.name));
end $$;

create function public.set_role_permission(p_role uuid, p_permission text, p_granted boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.roles := private.require_role_control(p_role);
begin
  if not private.has_permission(p_permission) then perform private.fail('outranked'); end if;
  if p_granted then
    insert into public.role_permissions (role_id, permission_key) values (p_role, p_permission) on conflict do nothing;
  else
    delete from public.role_permissions where role_id = p_role and permission_key = p_permission;
  end if;
  perform private.log(case when p_granted then 'permission.grant' else 'permission.remove' end, 'role', p_role::text,
    jsonb_build_object('role', r.name, 'permission', p_permission));
end $$;

create function public.update_community_settings(p_messages_per_minute int, p_max_group_size int, p_welcome_message text, p_registration_open boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.community_settings;
begin
  perform private.require('settings.manage');
  select * into s from public.community_settings for update;
  if p_registration_open is distinct from s.registration_open then perform private.require('owner.settings'); end if;
  update public.community_settings set messages_per_minute = p_messages_per_minute, max_group_size = p_max_group_size,
    welcome_message = p_welcome_message, registration_open = p_registration_open where id;
  perform private.log('settings.update', 'settings', null, jsonb_build_object('messages_per_minute', p_messages_per_minute,
    'max_group_size', p_max_group_size, 'registration_open', p_registration_open));
end $$;
