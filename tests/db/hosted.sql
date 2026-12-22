-- What a hosted Supabase project already contains before our migrations run.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role supabase_auth_admin nologin;
-- Hosted "postgres" is NOT a superuser: it bypasses RLS and holds explicit grants. PGlite's own
-- postgres is a superuser, so migrations run as this role instead, to catch missing privileges.
create role project_owner nologin nosuperuser bypassrls createrole;

create schema extensions;
create extension pgcrypto with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role, project_owner;

do $$ begin execute format('grant create, connect on database %I to project_owner', current_database()); end $$;
grant all on schema public to project_owner;
grant usage on schema public to anon, authenticated, service_role;
-- The trap: everything new in public is handed to the API roles unless a migration takes it back.
alter default privileges for role project_owner in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role project_owner in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role project_owner in schema public grant all on functions to anon, authenticated, service_role;

-- auth
create schema auth authorization supabase_auth_admin;
grant usage on schema auth to anon, authenticated, service_role, project_owner;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  email_change text default '',
  phone_change text default '',
  last_sign_in_at timestamptz,
  created_at timestamptz default now()
);
alter table auth.users owner to supabase_auth_admin;
alter table auth.users enable row level security;
grant all on auth.users to project_owner, service_role;
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

-- storage
create schema storage;
grant usage on schema storage to anon, authenticated, service_role, project_owner;
create table storage.buckets (
  id text primary key, name text not null unique, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now()
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets,
  name text,
  owner_id text,
  metadata jsonb,
  created_at timestamptz default now(),
  unique (bucket_id, name)
);
alter table storage.buckets owner to project_owner;
alter table storage.objects owner to project_owner;
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare parts text[] := string_to_array(name, '/');
begin return parts[1:array_length(parts, 1) - 1]; end $$;

-- realtime
create schema realtime;
grant usage on schema realtime to anon, authenticated, service_role, project_owner;
create table realtime.messages (
  id uuid primary key default gen_random_uuid(),
  topic text not null, extension text not null, event text, payload jsonb,
  private boolean default false, inserted_at timestamp not null default now()
);
alter table realtime.messages owner to project_owner;
alter table realtime.messages enable row level security;
grant select, insert, update on realtime.messages to anon, authenticated, service_role;
create function realtime.topic() returns text language sql stable as $$
  select nullif(current_setting('realtime.topic', true), '')
$$;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void
language sql as $$
  insert into realtime.messages (payload, event, topic, private, extension) values ($1, $2, $3, $4, 'broadcast')
$$;
