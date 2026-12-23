-- Members choose the figure they are seen as in the chat and in the casino. It is one more word in profiles.decor;
-- the list is the one in src/lib/figures.ts. Nothing stored changes: whoever hasn't chosen gets one from their id.
create or replace function private.valid_decor(d jsonb) returns boolean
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
        when 'figure' then v #>> '{}' in ('kage','vex','nova','hex','fang','rook')
        else false end, false));
$$;
