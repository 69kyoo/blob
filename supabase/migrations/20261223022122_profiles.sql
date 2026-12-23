-- What members do with their profile: words about themselves and how it looks.
-- One document instead of a dozen columns, because all of it is optional and it is always read and saved together.

create function private.valid_decor(d jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(d) = 'object' and pg_catalog.octet_length(d::text) <= 2000
    and not exists (
      select 1 from pg_catalog.jsonb_each(case when jsonb_typeof(d) = 'object' then d else '{}' end) as e(k, v)
      where jsonb_typeof(v) <> 'string' or not coalesce(case k
        -- words
        when 'status' then char_length(v #>> '{}') <= 60
        when 'pronouns' then char_length(v #>> '{}') <= 24
        when 'place' then char_length(v #>> '{}') <= 40
        when 'link' then char_length(v #>> '{}') <= 120 and v #>> '{}' ~ '^https://[^\s/@:]+\.[^\s/@:]+(/\S*)?$'
        -- looks
        when 'scene' then v #>> '{}' in ('pier','lake','shore','tree','camp','observatory','isles','valley')
        when 'sky' then v #>> '{}' in ('starlight','aurora','meteors','moonrise','dusk','day')
        when 'ring' then v #>> '{}' in ('halo','orbit','petals','flame','crown','ice','bubbles','stars')
        when 'letters' then v #>> '{}' in ('glow','blend','carved','round','wave','chrome')
        when 'effect' then v #>> '{}' in ('stars','petals','snow','bubbles','hearts','fireflies')
        when 'buddy' then v #>> '{}' in ('jelly','ghost','cat','star','moon','shroom','dragon','comet')
        when 'tint' then v #>> '{}' in ('violet','orchid','magenta','rose','indigo','dusk','gold','mint','ice')
        else false end, false));
$$;
revoke all on function private.valid_decor(jsonb) from public, anon;
-- A check runs with the rights of whoever writes the row.
grant execute on function private.valid_decor(jsonb) to authenticated, service_role;

alter table public.profiles add column decor jsonb not null default '{}' constraint profiles_decor_check check (private.valid_decor(decor));
grant update (decor) on public.profiles to authenticated;
