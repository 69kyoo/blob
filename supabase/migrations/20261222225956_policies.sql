-- Blob: who may touch what. Everything starts closed.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
-- hosted Supabase grants these by default; later migrations start closed too
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

do $$ declare t regclass; begin
  for t in select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public','private') and c.relkind = 'r' loop
    execute format('alter table %s enable row level security', t);
  end loop;
end $$;

-- helpers that policies call
grant usage on schema private to authenticated;
grant execute on function private.is_active(), private.has_permission(text), private.in_conversation(uuid),
  private.manages_group(uuid), private.as_uuid(text), private.can_use_topic(text, text, boolean), private.upload_allowed()
  to authenticated;

-- ───────────── reads
grant select on public.roles, public.permissions, public.role_permissions, public.profiles, public.user_roles,
  public.user_settings, public.invitation_redemptions, public.conversations, public.conversation_members, public.messages,
  public.message_reactions, public.reports, public.moderation_actions, public.community_settings, public.audit_logs to authenticated;
-- code_hash stays out of reach even for admins
grant select (id, code_hint, note, max_uses, use_count, expires_at, grants_role_id, created_by, created_at, revoked_at, revoked_by)
  on public.invitations to authenticated;

create policy "members read roles" on public.roles for select to authenticated using ((select private.is_active()));
create policy "role managers read permissions" on public.permissions for select to authenticated
  using ((select private.has_permission('roles.manage')));
create policy "role managers read role permissions" on public.role_permissions for select to authenticated
  using ((select private.has_permission('roles.manage')));
create policy "members read profiles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_active()));
create policy "members read who has which role" on public.user_roles for select to authenticated using ((select private.is_active()));
create policy "own settings" on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
create policy "inviters read invitations" on public.invitations for select to authenticated
  using ((select private.has_permission('invitations.manage')));
create policy "inviters read redemptions" on public.invitation_redemptions for select to authenticated
  using ((select private.has_permission('invitations.manage')));
create policy "participants read conversations" on public.conversations for select to authenticated using (private.in_conversation(id));
create policy "participants read membership" on public.conversation_members for select to authenticated
  using (private.in_conversation(conversation_id));
create policy "participants read messages" on public.messages for select to authenticated using (private.in_conversation(conversation_id));
create policy "participants read reactions" on public.message_reactions for select to authenticated
  using (exists (select 1 from public.messages m where m.id = message_id and private.in_conversation(m.conversation_id)));
create policy "reviewers read reports" on public.reports for select to authenticated
  using ((select private.has_permission('reports.review')) and target_id is distinct from (select auth.uid()));
create policy "moderators read actions" on public.moderation_actions for select to authenticated
  using ((select private.has_permission('moderation.restrict')));
create policy "members read community settings" on public.community_settings for select to authenticated using ((select private.is_active()));
create policy "auditors read the log" on public.audit_logs for select to authenticated using ((select private.has_permission('audit.read')));

-- ───────────── the only direct writes: your own profile and settings
grant update (display_name, bio, avatar_path, aura, aura_form, onboarded_at) on public.profiles to authenticated;
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select private.has_permission('profile.edit')))
  with check (id = (select auth.uid()));
grant update (theme, reduce_motion, share_presence, tour_completed_at) on public.user_settings to authenticated;
create policy "edit own settings" on public.user_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────── operations
grant execute on function
  public.my_access(), public.list_conversations(), public.start_direct(uuid), public.send_message(uuid, text, uuid, bigint),
  public.edit_message(bigint, text), public.delete_message(bigint), public.mark_read(uuid, bigint),
  public.create_group(text, text, uuid[]), public.update_group(uuid, text, text, text, boolean),
  public.add_group_members(uuid, uuid[]), public.remove_group_member(uuid, uuid), public.set_group_role(uuid, uuid, text),
  public.leave_group(uuid), public.submit_report(text, text, bigint, uuid), public.resolve_report(uuid, text, text),
  public.moderate_user(uuid, text, text, int, uuid), public.lift_moderation(uuid), public.remove_reported_message(uuid, text),
  public.admin_overview(), public.admin_members(text, int, int), public.create_invitation(text, int, timestamptz),
  public.revoke_invitation(uuid), public.set_member_role(uuid, uuid, boolean), public.transfer_ownership(uuid),
  public.create_role(text, int), public.delete_role(uuid), public.set_role_permission(uuid, text, boolean),
  public.update_community_settings(int, int, text, boolean)
  to authenticated;
grant execute on function public.auth_gateway_ok(text), public.auth_begin_login(text, text),
  public.auth_finish_login(uuid, text, text), public.auth_begin_registration(text, text, text) to service_role;

-- ───────────── realtime (private channels)
create policy "blob listen" on realtime.messages for select to authenticated
  using (private.can_use_topic((select realtime.topic()), extension, false));
create policy "blob signal" on realtime.messages for insert to authenticated
  with check (private.can_use_topic((select realtime.topic()), extension, true));

-- ───────────── storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', false, 262144, array['image/webp','image/jpeg','image/png']),
  ('group-images', 'group-images', false, 262144, array['image/webp','image/jpeg','image/png']);

create policy "members see avatars" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (select private.is_active()));
create policy "upload own avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.has_permission('profile.edit')) and (select private.upload_allowed()));
create policy "delete own avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "participants see group images" on storage.objects for select to authenticated
  using (bucket_id = 'group-images' and private.in_conversation(private.as_uuid((storage.foldername(name))[1])));
create policy "group managers upload images" on storage.objects for insert to authenticated
  with check (bucket_id = 'group-images' and private.manages_group(private.as_uuid((storage.foldername(name))[1]))
    and (select private.upload_allowed()));
create policy "group managers delete images" on storage.objects for delete to authenticated
  using (bucket_id = 'group-images' and private.manages_group(private.as_uuid((storage.foldername(name))[1])));
