-- Blob: the casino. Coins are play money: nothing here can be bought with, or turned into, real money.
-- Every table is private and every rule lives in the functions below; the browser only draws what they answer.
-- Locks are always taken in this order: the game, then the trade, then items, then players by id, then the pot.

insert into public.permissions (key, category, description) values ('casino.play', 'Casino', 'Play and trade with coins in the casino');
insert into public.role_permissions (role_id, permission_key) select id, 'casino.play' from public.roles;

-- ───────────── tables
create table private.casino_players (
  user_id uuid primary key references public.profiles on delete cascade,
  adult_at timestamptz not null default now(),
  coins bigint not null default 0 check (coins >= 0),
  hat bigint, trail bigint,
  daily_on date, streak int not null default 0, sip_at timestamptz,
  -- what today's games did to the purse; a stake counts as lost until something comes back
  day date not null default current_date, day_net bigint not null default 0,
  loss_limit int not null default 1000 check (loss_limit between 0 and 100000),
  next_limit int check (next_limit between 0 and 100000), next_limit_on date,
  break_until timestamptz
);
create table private.casino_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  amount bigint not null, balance bigint not null, reason text not null, ref text not null default '', at timestamptz not null default now()
);
create index on private.casino_ledger (user_id, id desc);
create index on private.casino_ledger (at);
create table private.casino_catalogue (
  key text primary key, kind text not null check (kind in ('hat','trail')), name text not null, price int not null check (price > 0),
  supply int, made int not null default 0, check (supply is null or made <= supply)
);
create table private.casino_trades (
  id bigint generated always as identity primary key,
  from_user uuid not null references public.profiles on delete cascade, to_user uuid references public.profiles on delete set null,
  give_coins bigint not null default 0 check (give_coins >= 0), want_coins bigint not null default 0 check (want_coins >= 0),
  give_items bigint[] not null default '{}', want_items bigint[] not null default '{}',
  status text not null default 'open' check (status in ('open','accepted','declined','withdrawn','expired')),
  created_at timestamptz not null default now(), expires_at timestamptz not null default now() + interval '3 days', closed_at timestamptz
);
create index on private.casino_trades (from_user) where status = 'open';
create index on private.casino_trades (to_user) where status = 'open';
create table private.casino_items (
  id bigint generated always as identity primary key,
  key text not null references private.casino_catalogue, serial int not null,
  owner uuid not null references public.profiles on delete cascade, got_at timestamptz not null default now(),
  trade_id bigint references private.casino_trades on delete set null,  -- promised in an open trade
  unique (key, serial)
);
create index on private.casino_items (owner);
create index on private.casino_items (trade_id);
alter table private.casino_players add foreign key (hat) references private.casino_items on delete set null, add foreign key (trail) references private.casino_items on delete set null;

-- Fairness: the hash of each seed is shown before anyone plays, the seed itself afterwards.
create table private.casino_seeds (
  id bigint generated always as identity primary key, user_id uuid not null references public.profiles on delete cascade,
  seed bytea not null, client text not null, nonce int not null default 0, started_at timestamptz not null default now(), ended_at timestamptz
);
create unique index on private.casino_seeds (user_id) where ended_at is null;
create table private.casino_spins (
  id bigint generated always as identity primary key, user_id uuid not null references public.profiles on delete cascade,
  seed_id bigint not null references private.casino_seeds on delete cascade, nonce int not null, bet int not null, stops int[] not null, won bigint not null, at timestamptz not null default now()
);
create index on private.casino_spins (user_id, id desc);
create index on private.casino_spins (seed_id);
create table private.casino_pot (one boolean primary key default true check (one), hundredths bigint not null);
insert into private.casino_pot values (true, 200000);

create table private.casino_roulette (round bigint primary key, seed bytea not null, number int check (number between 0 and 36));
create table private.casino_roulette_bets (
  round bigint not null references private.casino_roulette on delete cascade, user_id uuid not null references public.profiles on delete cascade,
  bets jsonb not null, total int not null, won bigint, primary key (round, user_id)
);
create index on private.casino_roulette_bets (user_id, round desc);
create index on private.casino_roulette_bets (round) where won is null;

create table private.casino_blackjack (
  round bigint generated always as identity primary key, phase text not null default 'bets' check (phase in ('bets','play','done')),
  seed bytea not null, shoe int[] not null, dealt int not null default 0, dealer int[] not null default '{}',
  until timestamptz not null, latest timestamptz, at timestamptz not null default now()
);
create table private.casino_hands (
  round bigint not null references private.casino_blackjack on delete cascade, seat int not null check (seat between 0 and 4), hand int not null default 0,
  user_id uuid not null references public.profiles on delete cascade, cards int[] not null default '{}', bet int not null,
  state text not null default 'wait' check (state in ('wait','play','stand','bust','natural')), doubled boolean not null default false, won bigint,
  primary key (round, seat, hand)
);
create index on private.casino_hands (user_id, round desc);

create table private.casino_duels (
  id bigint generated always as identity primary key, a uuid not null references public.profiles on delete cascade, b uuid references public.profiles on delete cascade,
  against uuid references public.profiles on delete cascade, stake int not null, seed bytea not null, rolls int[], winner uuid references public.profiles on delete set null,
  status text not null default 'open' check (status in ('open','done','closed')), at timestamptz not null default now(), done_at timestamptz
);
create index on private.casino_duels (a, id desc);
create index on private.casino_duels (b, id desc);
create index on private.casino_duels (against);
create index on private.casino_duels (at) where status = 'open';

do $$ declare t text; begin
  foreach t in array array['players','ledger','catalogue','trades','items','seeds','spins','pot','roulette','roulette_bets','blackjack','hands','duels'] loop
    execute format('alter table private.casino_%s enable row level security', t);
    execute format('revoke all on private.casino_%s from public, anon, authenticated', t);
  end loop;
end $$;

insert into private.casino_catalogue (key, kind, name, price, supply) values
  ('party','hat','Party hat',150,null), ('cap','hat','Mushroom cap',250,null), ('bow','hat','Big bow',300,null), ('flower','hat','Lily',350,null),
  ('horns','hat','Little horns',500,null), ('propeller','hat','Propeller cap',650,null), ('wizard','hat','Star wizard',900,null), ('tophat','hat','High roller',1200,null),
  ('antlers','hat','Crystal antlers',1800,100), ('halo','hat','Halo',2500,50), ('saturn','hat','Saturn ring',4000,25), ('crown','hat','The crown',10000,10),
  ('sparks','trail','Sparks',400,null), ('bubbles','trail','Bubbles',400,null), ('petals','trail','Petals',600,null), ('coins','trail','Golden trail',2000,100), ('comet','trail','Comet tail',5000,20);

-- ───────────── chance
/* One whole number below each size, in order, out of HMAC-SHA256(seed, message:0), (seed, message:1), …
   Four bytes make a number; those past the last full multiple of the size are thrown away, so nothing is favoured.
   src/lib/casino/fair.ts does exactly the same in the browser. */
create function private.casino_draw(p_seed bytea, p_message text, p_sizes int[]) returns int[]
language plpgsql immutable set search_path = '' as $$
declare drawn int[] := '{}'; b bytea; i int := 0; o int; n int; v bigint;
begin
  foreach n in array p_sizes loop
    loop
      if i % 8 = 0 then b := extensions.hmac(convert_to(p_message || ':' || (i / 8), 'UTF8'), p_seed, 'sha256'); end if;
      o := (i % 8) * 4; i := i + 1;
      v := get_byte(b, o)::bigint * 16777216 + get_byte(b, o + 1) * 65536 + get_byte(b, o + 2) * 256 + get_byte(b, o + 3);
      exit when v < 4294967296 / n * n;
    end loop;
    drawn := array_append(drawn, (v % n)::int);
  end loop;
  return drawn;
end $$;
create function private.casino_hash(p_seed bytea) returns text language sql immutable set search_path = '' as $$ select encode(sha256(p_seed), 'hex') $$;

-- ───────────── purses
create function private.casino_tell(p_event text, p_payload jsonb) returns void
language sql security definer set search_path = '' as $$ select realtime.send(p_payload, p_event, 'casino:tables', true) $$;
create function private.casino_ms(p timestamptz) returns bigint language sql immutable set search_path = '' as $$ select floor(extract(epoch from p) * 1000)::bigint $$;

create function private.casino_me() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.require('casino.play');
begin
  if not exists (select 1 from private.casino_players where user_id = u) then perform private.fail('casino_age'); end if;
  return u;
end $$;

/* The only way coins ever move. `p_game` counts towards today's result. */
create function private.casino_move(p_user uuid, p_amount bigint, p_reason text, p_ref text default '', p_game boolean default false) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if p_amount = 0 then return (select coins from private.casino_players where user_id = p_user); end if;
  update private.casino_players set coins = coins + p_amount,
      day_net = case when day = current_date then day_net else 0 end + case when p_game then p_amount else 0 end, day = current_date
    where user_id = p_user and coins + p_amount >= 0 returning coins into v;
  if v is null then perform private.fail('casino_poor'); end if;
  insert into private.casino_ledger (user_id, amount, balance, reason, ref) values (p_user, p_amount, v, p_reason, p_ref);
  return v;
end $$;

/* Puts coins at risk: refuses during a break and when losing them would pass today's limit. */
create function private.casino_stake(p_user uuid, p_amount bigint, p_reason text, p_ref text default '') returns bigint
language plpgsql security definer set search_path = '' as $$
declare p private.casino_players; v_limit int; v_net bigint;
begin
  select * into p from private.casino_players where user_id = p_user for update;
  if p.break_until > now() then perform private.fail('casino_break', private.casino_ms(p.break_until)::text); end if;
  v_limit := case when p.next_limit_on <= current_date then p.next_limit else p.loss_limit end;
  v_net := case when p.day = current_date then p.day_net else 0 end;
  if p_amount > 0 and v_net - p_amount < -v_limit then perform private.fail('casino_limit', greatest(0, v_limit + v_net)::text); end if;
  return private.casino_move(p_user, -p_amount, p_reason, p_ref, true);
end $$;

create function private.casino_look(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.user_id, 'hat', h.key, 'trail', t.key) from private.casino_players p
  left join private.casino_items h on h.id = p.hat left join private.casino_items t on t.id = p.trail where p.user_id = p_user
$$;
create function private.casino_items_json(p_ids bigint[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'key', key, 'serial', serial) order by id), '[]') from private.casino_items where id = any(p_ids)
$$;
create function private.casino_trade_json(t private.casino_trades) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'from', t.from_user, 'to', t.to_user, 'give_coins', t.give_coins, 'want_coins', t.want_coins, 'status', t.status,
    'give', private.casino_items_json(t.give_items), 'want', private.casino_items_json(t.want_items), 'at', private.casino_ms(t.created_at), 'expires', private.casino_ms(t.expires_at))
$$;

create function private.casino_purse(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('coins', p.coins, 'hat', p.hat, 'trail', p.trail, 'streak', case when p.daily_on >= current_date - 1 then p.streak else 0 end,
    'daily', p.daily_on is distinct from current_date, 'sip_at', private.casino_ms(p.sip_at + interval '30 minutes'),
    'net', case when p.day = current_date then p.day_net else 0 end,
    'limit', case when p.next_limit_on <= current_date then p.next_limit else p.loss_limit end,
    'next_limit', case when p.next_limit_on > current_date then p.next_limit end,
    'break_until', case when p.break_until > now() then private.casino_ms(p.break_until) end)
  from private.casino_players p where p.user_id = p_user
$$;

-- ───────────── slots: three reels of 24, five lines, a fifth of the bet on each
create function private.casino_symbol(p_reel int, p_at int) returns int
language sql immutable set search_path = '' as $$
  -- 0 blob (stands in for any), 1 moon, 2 star, 3 crystal, 4 mushroom, 5 lantern, 6 leaf
  select substr((array['064536254615364256346524','056346526416534625463564','045624365146523645632546'])[p_reel], p_at % 24 + 1, 1)::int
$$;
create function private.casino_line(a int, b int, c int) returns int
language sql immutable set search_path = '' as $$
  select case when (a = 0 or b = 0 or a = b) and (a = 0 or c = 0 or a = c) and (b = 0 or c = 0 or b = c) then (array[250,100,40,25,15,10,6])[greatest(a, b, c) + 1]
    when a = 6 and b = 6 then 2 else 0 end
$$;
/* What five coins win with the reels standing like this. */
create function private.casino_slot_pays(p_stops int[]) returns int
language sql immutable set search_path = '' as $$
  select sum(private.casino_line(private.casino_symbol(1, p_stops[1] + l.a), private.casino_symbol(2, p_stops[2] + l.b), private.casino_symbol(3, p_stops[3] + l.c)))::int
  from (values (1,1,1),(0,0,0),(2,2,2),(0,1,2),(2,1,0)) l(a, b, c)
$$;

create function private.casino_seed(p_user uuid) returns private.casino_seeds
language plpgsql security definer set search_path = '' as $$
declare s private.casino_seeds;
begin
  select * into s from private.casino_seeds where user_id = p_user and ended_at is null;
  if s.id is null then
    insert into private.casino_seeds (user_id, seed, client) values (p_user, extensions.gen_random_bytes(32), encode(extensions.gen_random_bytes(8), 'hex'))
    on conflict (user_id) where ended_at is null do nothing;
    select * into s from private.casino_seeds where user_id = p_user and ended_at is null;
  end if;
  return s;
end $$;

create function public.casino_spin(p_bet int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); s private.casino_seeds; v_stops int[]; v_won bigint; v_pot bigint; v_jackpot bigint := 0;
begin
  if p_bet is null or p_bet < 5 or p_bet > 500 or p_bet % 5 <> 0 then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('casino.spin', 50, 60);
  perform private.casino_stake(u, p_bet, 'slots');
  perform private.casino_seed(u);
  update private.casino_seeds set nonce = nonce + 1 where user_id = u and ended_at is null returning * into s;
  v_stops := private.casino_draw(s.seed, 'slots:' || s.client || ':' || s.nonce, array[24,24,24]);
  v_won := private.casino_slot_pays(v_stops) * (p_bet / 5);
  -- One coin in a hundred feeds the pot. Three blobs on the middle line take a share as large as the bet: all of it at 500.
  update private.casino_pot set hundredths = hundredths + p_bet returning hundredths into v_pot;
  if private.casino_symbol(1, v_stops[1] + 1) + private.casino_symbol(2, v_stops[2] + 1) + private.casino_symbol(3, v_stops[3] + 1) = 0 then
    v_jackpot := v_pot * p_bet / 500 / 100;
    update private.casino_pot set hundredths = greatest(200000, hundredths - v_jackpot * 100) returning hundredths into v_pot;
  end if;
  insert into private.casino_spins (user_id, seed_id, nonce, bet, stops, won) values (u, s.id, s.nonce, p_bet, v_stops, v_won + v_jackpot);
  perform private.casino_move(u, v_won + v_jackpot, 'slots', s.id || ':' || s.nonce, true);
  if v_won + v_jackpot >= p_bet * 10 then
    perform private.casino_tell('win', jsonb_build_object('user', u, 'game', case when v_jackpot > 0 then 'jackpot' else 'slots' end, 'won', v_won + v_jackpot, 'pot', v_pot / 100));
  end if;
  return jsonb_build_object('stops', v_stops, 'won', v_won + v_jackpot, 'jackpot', v_jackpot, 'nonce', s.nonce, 'pot', v_pot / 100, 'purse', private.casino_purse(u));
end $$;

/* Shows the seed used so far and starts another with the player's own words in it. */
create function public.casino_reseed(p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); s private.casino_seeds; n private.casino_seeds;
begin
  if p_client is null or p_client !~ '^[A-Za-z0-9_-]{1,64}$' then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('casino.seed', 10, 60);
  perform private.casino_seed(u);
  update private.casino_seeds set ended_at = clock_timestamp() where user_id = u and ended_at is null returning * into s;
  insert into private.casino_seeds (user_id, seed, client) values (u, extensions.gen_random_bytes(32), p_client) returning * into n;
  return jsonb_build_object('old', jsonb_build_object('seed', encode(s.seed, 'hex'), 'hash', private.casino_hash(s.seed), 'client', s.client, 'nonce', s.nonce),
    'now', jsonb_build_object('hash', private.casino_hash(n.seed), 'client', n.client, 'nonce', 0));
end $$;

-- ───────────── roulette: one wheel for everyone, a round every 30 seconds, bets for the first 20
create function private.casino_round(p_round bigint) returns private.casino_roulette
language plpgsql security definer set search_path = '' as $$
declare r private.casino_roulette;
begin
  select * into r from private.casino_roulette where round = p_round;
  if r.round is null then
    insert into private.casino_roulette (round, seed) values (p_round, extensions.gen_random_bytes(32)) on conflict do nothing;
    select * into r from private.casino_roulette where round = p_round;
  end if;
  return r;
end $$;

create function private.casino_covers(p_key text, p_number int) returns boolean
language sql immutable set search_path = '' as $$
  select case p_key
    when 'red' then p_number in (1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36)
    when 'black' then p_number > 0 and p_number not in (1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36)
    when 'even' then p_number > 0 and p_number % 2 = 0 when 'odd' then p_number % 2 = 1
    when 'low' then p_number between 1 and 18 when 'high' then p_number > 18
    when 'd1' then p_number between 1 and 12 when 'd2' then p_number between 13 and 24 when 'd3' then p_number > 24
    when 'c1' then p_number % 3 = 1 when 'c2' then p_number % 3 = 2 when 'c3' then p_number > 0 and p_number % 3 = 0
    else p_key = p_number::text end
$$;
/* Stake included. A single number pays 35 to 1. */
create function private.casino_pays(p_key text) returns int
language sql immutable set search_path = '' as $$
  select case when p_key in ('red','black','even','odd','low','high') then 2 when p_key in ('d1','d2','d3','c1','c2','c3') then 3
    when p_key ~ '^([0-9]|[12][0-9]|3[0-6])$' then 36 end
$$;

create function private.casino_roulette_json(p_round bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('round', r.round, 'hash', private.casino_hash(r.seed), 'number', r.number, 'seed', case when r.number is not null then encode(r.seed, 'hex') end,
    'bets', (select coalesce(jsonb_agg(jsonb_build_object('user', b.user_id, 'bets', b.bets, 'total', b.total, 'won', b.won)), '[]') from private.casino_roulette_bets b where b.round = r.round))
  from private.casino_roulette r where r.round = p_round
$$;

/* Lets the ball fall, once, for a round whose bets are closed. Whoever asks first makes it happen; the number was fixed long before. */
create function private.casino_settle_roulette(p_round bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare r private.casino_roulette; b record; n int; w bigint;
begin
  if extract(epoch from clock_timestamp()) < p_round * 30 + 20 then return; end if;
  select * into r from private.casino_roulette where round = p_round for update;
  if r.round is null or r.number is not null then return; end if;
  n := (private.casino_draw(r.seed, 'roulette:' || p_round, array[37]))[1];
  update private.casino_roulette set number = n where round = p_round;
  for b in select * from private.casino_roulette_bets where round = p_round order by user_id loop
    select coalesce(sum(value::bigint * private.casino_pays(key)), 0) into w from jsonb_each_text(b.bets) where private.casino_covers(key, n);
    update private.casino_roulette_bets set won = w where round = p_round and user_id = b.user_id;
    perform private.casino_move(b.user_id, w, 'roulette', p_round::text, true);
  end loop;
  perform private.casino_tell('roulette', private.casino_roulette_json(p_round));
end $$;

create function public.casino_roulette(p_round bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); t numeric := extract(epoch from clock_timestamp()); k bigint := coalesce(p_round, floor(t / 30)::bigint);
begin
  perform private.limit_or_fail('casino.roulette', 40, 60);
  if k > floor(t / 30) or k < floor(t / 30) - 20 then perform private.fail('not_found'); end if;
  perform private.casino_round(k);
  perform private.casino_settle_roulette(k);
  return private.casino_roulette_json(k) || jsonb_build_object('now', private.casino_ms(clock_timestamp()), 'purse', private.casino_purse(u));
end $$;

/* The whole of the caller's bet for this round, like {"red": 10, "17": 5}. Calling again replaces it. */
create function public.casino_roulette_bet(p_round bigint, p_bets jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); v_total bigint; v_old int; r private.casino_roulette;
begin
  perform private.limit_or_fail('casino.bet', 60, 60);
  if p_bets is null or jsonb_typeof(p_bets) <> 'object' or (select count(*) from jsonb_object_keys(p_bets)) > 49
    or exists (select 1 from jsonb_each(p_bets) where private.casino_pays(key) is null or jsonb_typeof(value) <> 'number' or value::text !~ '^[1-9][0-9]{0,3}$') then perform private.fail('invalid'); end if;
  if p_round <> floor(extract(epoch from clock_timestamp()) / 30) then perform private.fail('casino_closed'); end if;
  perform private.casino_round(p_round);
  select * into r from private.casino_roulette where round = p_round for update;
  if r.number is not null or extract(epoch from clock_timestamp()) >= p_round * 30 + 20 then perform private.fail('casino_closed'); end if;
  select coalesce(sum(value::bigint), 0) into v_total from jsonb_each_text(p_bets);
  if v_total > 1000 then perform private.fail('casino_table_limit', '1000'); end if;
  select total into v_old from private.casino_roulette_bets where round = p_round and user_id = u;
  perform private.casino_stake(u, v_total - coalesce(v_old, 0), 'roulette', p_round::text);
  if v_total = 0 then delete from private.casino_roulette_bets where round = p_round and user_id = u;
  else insert into private.casino_roulette_bets (round, user_id, bets, total) values (p_round, u, p_bets, v_total)
    on conflict (round, user_id) do update set bets = excluded.bets, total = excluded.total; end if;
  perform private.casino_tell('bets', jsonb_build_object('round', p_round, 'user', u, 'bets', p_bets, 'total', v_total));
  return private.casino_purse(u);
end $$;

-- ───────────── blackjack: one table, five seats, everyone plays their hand at the same time
create function private.casino_value(p_cards int[]) returns int
language sql immutable set search_path = '' as $$
  select (case when bool_or(c % 13 = 0) and sum(least(c % 13 + 1, 10)) <= 11 then 10 else 0 end + coalesce(sum(least(c % 13 + 1, 10)), 0))::int from unnest(p_cards) c
$$;
/* Six packs, shuffled anew for every round. */
create function private.casino_shuffle(p_seed bytea, p_message text) returns int[]
language plpgsql immutable set search_path = '' as $$
declare cards int[] := array(select g % 52 from generate_series(0, 311) g order by g); d int[]; j int; x int;
begin
  d := private.casino_draw(p_seed, p_message, array(select 312 - g from generate_series(0, 310) g order by g));
  for i in 1..311 loop j := i + d[i]; x := cards[i]; cards[i] := cards[j]; cards[j] := x; end loop;
  return cards;
end $$;

create function private.casino_table_json(p_round bigint default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('round', t.round, 'phase', t.phase, 'hash', private.casino_hash(t.seed), 'until', private.casino_ms(t.until),
    'dealer', case when t.phase = 'done' then to_jsonb(t.dealer) else to_jsonb(t.dealer[1:1]) end, 'seed', case when t.phase = 'done' then encode(t.seed, 'hex') end,
    'hands', (select coalesce(jsonb_agg(jsonb_build_object('seat', h.seat, 'hand', h.hand, 'user', h.user_id, 'cards', h.cards, 'bet', h.bet, 'state', h.state, 'doubled', h.doubled, 'won', h.won) order by h.seat, h.hand), '[]')
      from private.casino_hands h where h.round = t.round))
  from private.casino_blackjack t where t.round = coalesce(p_round, (select max(round) from private.casino_blackjack))
$$;

create function private.casino_finish_table(p_round bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare t private.casino_blackjack; h record; d int; v int; w bigint; bj boolean;
begin
  update private.casino_hands set state = 'stand' where round = p_round and state = 'play';
  select * into t from private.casino_blackjack where round = p_round;
  bj := cardinality(t.dealer) = 2 and private.casino_value(t.dealer) = 21;
  if exists (select 1 from private.casino_hands where round = p_round and state = 'stand') then
    while private.casino_value(t.dealer) < 17 loop t.dealt := t.dealt + 1; t.dealer := t.dealer || t.shoe[t.dealt]; end loop;
  end if;
  d := private.casino_value(t.dealer);
  for h in select * from private.casino_hands where round = p_round order by user_id, seat, hand loop
    v := private.casino_value(h.cards);
    w := case when h.state = 'bust' then 0 when h.state = 'natural' then case when bj then h.bet else h.bet * 5 / 2 end
      when bj then 0 when d > 21 or v > d then h.bet * 2 when v = d then h.bet else 0 end;
    update private.casino_hands set won = w where round = p_round and seat = h.seat and hand = h.hand;
    perform private.casino_move(h.user_id, w, 'blackjack', p_round::text, true);
  end loop;
  update private.casino_blackjack set phase = 'done', dealer = t.dealer, dealt = t.dealt, until = clock_timestamp() + interval '7 seconds' where round = p_round;
end $$;

/* Moves the table on when its time has come. Call with the table locked. Returns the newest round. */
create function private.casino_turn_table() returns private.casino_blackjack
language plpgsql security definer set search_path = '' as $$
declare t private.casino_blackjack; h record; c int[]; n int; v_dealer int[]; changed boolean := false;
begin
  perform pg_advisory_xact_lock(724001);
  select * into t from private.casino_blackjack order by round desc limit 1;
  if t.phase = 'bets' and t.until <= clock_timestamp() then
    select count(*) into n from private.casino_hands where round = t.round;
    v_dealer := array[t.shoe[n + 1], t.shoe[2 * n + 2]];
    for h in select seat, row_number() over (order by seat) as i from private.casino_hands where round = t.round loop
      c := array[t.shoe[h.i], t.shoe[n + 1 + h.i]];
      update private.casino_hands set cards = c, state = case when private.casino_value(c) = 21 then 'natural' else 'play' end where round = t.round and seat = h.seat;
    end loop;
    update private.casino_blackjack set phase = 'play', dealer = v_dealer, dealt = 2 * n + 2, until = clock_timestamp() + interval '22 seconds', latest = clock_timestamp() + interval '80 seconds' where round = t.round;
    -- the dealer looks under the second card at once
    if private.casino_value(v_dealer) = 21 or not exists (select 1 from private.casino_hands where round = t.round and state = 'play') then perform private.casino_finish_table(t.round); end if;
    changed := true;
  elsif t.phase = 'play' and t.until <= clock_timestamp() then perform private.casino_finish_table(t.round); changed := true; end if;
  if changed then
    perform private.casino_tell('blackjack', private.casino_table_json(t.round));
    select * into t from private.casino_blackjack where round = t.round;
  end if;
  return t;
end $$;

create function public.casino_blackjack() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me();
begin
  perform private.limit_or_fail('casino.table', 60, 60);
  perform private.casino_turn_table();
  return jsonb_build_object('table', private.casino_table_json(), 'now', private.casino_ms(clock_timestamp()), 'purse', private.casino_purse(u));
end $$;

create function public.casino_blackjack_bet(p_seat int, p_bet int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); t private.casino_blackjack; v_seed bytea; v_seat int; v_old private.casino_hands;
begin
  if p_seat is null or p_bet is null or p_seat not between 0 and 4 or p_bet < 10 or p_bet > 500 or p_bet % 10 <> 0 then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('casino.sit', 30, 60);
  t := private.casino_turn_table();
  if t.phase = 'play' then perform private.fail('casino_wait'); end if;
  if t.round is null or t.phase = 'done' then
    v_seed := extensions.gen_random_bytes(32);
    insert into private.casino_blackjack (seed, shoe, until) values (v_seed, '{}', clock_timestamp() + interval '12 seconds') returning * into t;
    update private.casino_blackjack set shoe = private.casino_shuffle(v_seed, 'blackjack:' || t.round) where round = t.round;
  end if;
  select * into v_old from private.casino_hands where round = t.round and user_id = u;
  if v_old.round is not null then  -- another chip on the same seat
    if v_old.bet + p_bet > 500 then perform private.fail('casino_table_limit', '500'); end if;
    perform private.casino_stake(u, p_bet, 'blackjack', t.round::text);
    update private.casino_hands set bet = bet + p_bet where round = t.round and user_id = u;
  else
    select s into v_seat from generate_series(0, 4) s where not exists (select 1 from private.casino_hands where round = t.round and seat = s) order by s <> p_seat, abs(s - p_seat) limit 1;
    if v_seat is null then perform private.fail('casino_full'); end if;
    perform private.casino_stake(u, p_bet, 'blackjack', t.round::text);
    insert into private.casino_hands (round, seat, user_id, bet) values (t.round, v_seat, u, p_bet);
  end if;
  -- a full table has nobody left to wait for
  if not exists (select 1 from generate_series(0, 4) s where not exists (select 1 from private.casino_hands where round = t.round and seat = s)) then
    update private.casino_blackjack set until = least(until, clock_timestamp() + interval '3 seconds') where round = t.round;
  end if;
  perform private.casino_tell('blackjack', private.casino_table_json(t.round));
  return jsonb_build_object('table', private.casino_table_json(t.round), 'now', private.casino_ms(clock_timestamp()), 'purse', private.casino_purse(u));
end $$;

/* Alone at the table there is nobody to wait for. */
create function public.casino_blackjack_deal() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); t private.casino_blackjack;
begin
  perform private.limit_or_fail('casino.table', 60, 60);
  t := private.casino_turn_table();
  if t.phase = 'bets' and u = all (select user_id from private.casino_hands where round = t.round) then
    update private.casino_blackjack set until = clock_timestamp() where round = t.round;
    perform private.casino_turn_table();
  end if;
  return jsonb_build_object('table', private.casino_table_json(), 'now', private.casino_ms(clock_timestamp()), 'purse', private.casino_purse(u));
end $$;

create function public.casino_blackjack_act(p_round bigint, p_hand int, p_act text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); t private.casino_blackjack; h private.casino_hands; c int[]; v int; aces boolean;
begin
  perform private.limit_or_fail('casino.act', 90, 60);
  t := private.casino_turn_table();
  if t.round is distinct from p_round or t.phase <> 'play' then perform private.fail('casino_late'); end if;
  select * into h from private.casino_hands where round = p_round and user_id = u and hand = p_hand;
  if h.round is null or h.state <> 'play' then perform private.fail('casino_late'); end if;
  -- this may end the round and pay everyone, so all purses are taken in order before any of them
  perform 1 from private.casino_players where user_id in (select user_id from private.casino_hands where round = p_round) order by user_id for update;
  if p_act = 'stand' then update private.casino_hands set state = 'stand' where round = p_round and seat = h.seat and hand = h.hand;
  elsif p_act in ('hit','double') then
    if p_act = 'double' then
      if cardinality(h.cards) <> 2 then perform private.fail('invalid'); end if;
      perform private.casino_stake(u, h.bet, 'blackjack', p_round::text);
      h.bet := h.bet * 2; h.doubled := true;
    end if;
    c := h.cards || t.shoe[t.dealt + 1]; v := private.casino_value(c);
    update private.casino_blackjack set dealt = dealt + 1 where round = p_round;
    update private.casino_hands set cards = c, bet = h.bet, doubled = h.doubled, state = case when v > 21 then 'bust' when v = 21 or h.doubled then 'stand' else 'play' end
      where round = p_round and seat = h.seat and hand = h.hand;
  elsif p_act = 'split' then
    if cardinality(h.cards) <> 2 or least(h.cards[1] % 13, 9) <> least(h.cards[2] % 13, 9) or exists (select 1 from private.casino_hands where round = p_round and seat = h.seat and hand = 1) then perform private.fail('invalid'); end if;
    perform private.casino_stake(u, h.bet, 'blackjack', p_round::text);
    aces := h.cards[1] % 13 = 0;  -- split aces get one card each
    update private.casino_blackjack set dealt = dealt + 2 where round = p_round;
    c := array[h.cards[1], t.shoe[t.dealt + 1]];
    update private.casino_hands set cards = c, state = case when aces or private.casino_value(c) = 21 then 'stand' else 'play' end where round = p_round and seat = h.seat and hand = 0;
    c := array[h.cards[2], t.shoe[t.dealt + 2]];
    insert into private.casino_hands (round, seat, hand, user_id, cards, bet, state) values (p_round, h.seat, 1, u, c, h.bet, case when aces or private.casino_value(c) = 21 then 'stand' else 'play' end);
  else perform private.fail('invalid'); end if;
  if not exists (select 1 from private.casino_hands where round = p_round and state = 'play') then perform private.casino_finish_table(p_round);
  else update private.casino_blackjack set until = least(latest, greatest(until, clock_timestamp() + interval '15 seconds')) where round = p_round; end if;
  perform private.casino_tell('blackjack', private.casino_table_json(p_round));
  return jsonb_build_object('table', private.casino_table_json(p_round), 'now', private.casino_ms(clock_timestamp()), 'purse', private.casino_purse(u));
end $$;

-- ───────────── dice between two people. The house takes nothing.
create function private.casino_duel_json(d private.casino_duels) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'a', d.a, 'b', d.b, 'against', d.against, 'stake', d.stake, 'hash', private.casino_hash(d.seed), 'rolls', d.rolls, 'winner', d.winner, 'status', d.status,
    'seed', case when d.status = 'done' then encode(d.seed, 'hex') end, 'at', private.casino_ms(d.at))
$$;
create function private.casino_close_duel(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare d private.casino_duels;
begin
  update private.casino_duels set status = 'closed', done_at = now() where id = p_id and status = 'open' returning * into d;
  if d.id is null then return; end if;
  perform private.casino_move(d.a, d.stake, 'duel', d.id::text, true);
  perform private.casino_tell('duel', private.casino_duel_json(d));
end $$;

create function public.casino_duel_open(p_stake int, p_against uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); d private.casino_duels;
begin
  if p_stake is null or p_stake < 10 or p_stake > 2000 then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('casino.duel', 12, 60);
  if p_against is not null and (p_against = u or not exists (select 1 from private.casino_players where user_id = p_against)) then perform private.fail('not_found'); end if;
  if p_against is not null and private.blocked_between(u, p_against) then perform private.fail('casino_blocked'); end if;
  for d in select * from private.casino_duels where a = u and status = 'open' order by id for update loop perform private.casino_close_duel(d.id); end loop;
  perform private.casino_stake(u, p_stake, 'duel');
  insert into private.casino_duels (a, against, stake, seed) values (u, p_against, p_stake, extensions.gen_random_bytes(32)) returning * into d;
  perform private.casino_tell('duel', private.casino_duel_json(d));
  return jsonb_build_object('duel', private.casino_duel_json(d), 'purse', private.casino_purse(u));
end $$;

create function public.casino_duel_take(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); d private.casino_duels; r int[]; i int := 1;
begin
  perform private.limit_or_fail('casino.duel', 12, 60);
  select * into d from private.casino_duels where id = p_id for update;
  if d.id is null or d.status <> 'open' or d.a = u or d.at < now() - interval '3 minutes' or (d.against is not null and d.against <> u) then perform private.fail('casino_gone'); end if;
  if private.blocked_between(u, d.a) then perform private.fail('casino_blocked'); end if;
  perform 1 from private.casino_players where user_id in (u, d.a) order by user_id for update;
  perform private.casino_stake(u, d.stake, 'duel', p_id::text);
  -- Two dice each. Equal sums roll again.
  r := private.casino_draw(d.seed, 'duel:' || p_id, array_fill(6, array[80]));
  while i < 77 and r[i] + r[i + 1] = r[i + 2] + r[i + 3] loop i := i + 4; end loop;
  d.rolls := array(select x + 1 from unnest(r[1:i + 3]) with ordinality q(x, n) order by n);
  d.winner := case when r[i] + r[i + 1] >= r[i + 2] + r[i + 3] then d.a else u end;
  update private.casino_duels set b = u, rolls = d.rolls, winner = d.winner, status = 'done', done_at = now() where id = p_id returning * into d;
  perform private.casino_move(d.winner, d.stake * 2, 'duel', p_id::text, true);
  perform private.casino_tell('duel', private.casino_duel_json(d));
  return jsonb_build_object('duel', private.casino_duel_json(d), 'purse', private.casino_purse(u));
end $$;

create function public.casino_duel_close(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me();
begin
  -- the one who asked takes it back, or the one who was asked says no
  perform 1 from private.casino_duels where id = p_id and status = 'open' and (a = u or against = u) for update;
  if not found then perform private.fail('casino_gone'); end if;
  perform private.casino_close_duel(p_id);
  return private.casino_purse(u);
end $$;

-- ───────────── shop and things
create function public.casino_buy(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); c private.casino_catalogue; i private.casino_items;
begin
  perform private.limit_or_fail('casino.buy', 20, 60);
  update private.casino_catalogue set made = made + 1 where key = p_key and (supply is null or made < supply) returning * into c;
  if c.key is null then perform private.fail(case when exists (select 1 from private.casino_catalogue where key = p_key) then 'casino_sold_out' else 'not_found' end); end if;
  perform private.casino_move(u, -c.price, 'shop', p_key);
  insert into private.casino_items (key, serial, owner) values (p_key, c.made, u) returning * into i;
  return jsonb_build_object('item', jsonb_build_object('id', i.id, 'key', i.key, 'serial', i.serial), 'purse', private.casino_purse(u));
end $$;

create function public.casino_wear(p_hat bigint, p_trail bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me();
begin
  perform private.limit_or_fail('casino.wear', 40, 60);
  if (p_hat is not null and not exists (select 1 from private.casino_items i join private.casino_catalogue c on c.key = i.key where i.id = p_hat and i.owner = u and i.trade_id is null and c.kind = 'hat'))
    or (p_trail is not null and not exists (select 1 from private.casino_items i join private.casino_catalogue c on c.key = i.key where i.id = p_trail and i.owner = u and i.trade_id is null and c.kind = 'trail')) then perform private.fail('not_found'); end if;
  update private.casino_players set hat = p_hat, trail = p_trail where user_id = u;
  perform private.casino_tell('look', private.casino_look(u));
  return private.casino_purse(u);
end $$;

create function public.casino_looks(p_users uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.casino_me();
  if cardinality(p_users) > 60 then perform private.fail('invalid'); end if;
  return (select coalesce(jsonb_agg(private.casino_look(user_id)), '[]') from private.casino_players where user_id = any(p_users));
end $$;

/* What someone else could trade. */
create function public.casino_things(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.blocked_between(private.casino_me(), p_user) then return '[]'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'key', key, 'serial', serial) order by id), '[]') from private.casino_items where owner = p_user and trade_id is null);
end $$;

/* Every new day brings coins, more for each day in a row. Whoever is nearly broke gets a sip in between. */
create function public.casino_fountain() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); p private.casino_players; n int;
begin
  perform private.limit_or_fail('casino.fountain', 10, 60);
  select * into p from private.casino_players where user_id = u for update;
  if p.daily_on is distinct from current_date then
    p.streak := case when p.daily_on = current_date - 1 then p.streak + 1 else 1 end;
    n := 200 + 50 * least(p.streak - 1, 6);
    update private.casino_players set daily_on = current_date, streak = p.streak where user_id = u;
  elsif p.coins < 100 and (p.sip_at is null or p.sip_at < now() - interval '30 minutes') then
    n := 50;
    update private.casino_players set sip_at = now() where user_id = u;
  else perform private.fail('casino_dry'); end if;
  perform private.casino_move(u, n, 'fountain');
  return jsonb_build_object('got', n, 'purse', private.casino_purse(u));
end $$;

-- ───────────── looking after yourself
/* A lower limit counts at once, a higher one from tomorrow. */
create function public.casino_set_limit(p_limit int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); p private.casino_players;
begin
  if p_limit is null or p_limit not between 0 and 100000 then perform private.fail('invalid'); end if;
  select * into p from private.casino_players where user_id = u for update;
  if p.next_limit_on <= current_date then p.loss_limit := p.next_limit; end if;
  if p_limit <= p.loss_limit then update private.casino_players set loss_limit = p_limit, next_limit = null, next_limit_on = null where user_id = u;
  else update private.casino_players set loss_limit = p.loss_limit, next_limit = p_limit, next_limit_on = current_date + 1 where user_id = u; end if;
  return private.casino_purse(u);
end $$;
/* Can be made longer, never shorter. */
create function public.casino_take_break(p_hours int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me();
begin
  if p_hours is null or p_hours not between 1 and 8760 then perform private.fail('invalid'); end if;
  update private.casino_players set break_until = greatest(break_until, now() + make_interval(hours => p_hours)) where user_id = u;
  return private.casino_purse(u);
end $$;

-- ───────────── trades: what is offered is set aside at once, so nobody can promise it twice
create function private.casino_close_trade(p_id bigint, p_status text) returns private.casino_trades
language plpgsql security definer set search_path = '' as $$
declare t private.casino_trades;
begin
  update private.casino_trades set status = p_status, closed_at = now() where id = p_id and status = 'open' returning * into t;
  if t.id is null then return null; end if;
  update private.casino_items set trade_id = null where trade_id = p_id;
  perform private.casino_move(t.from_user, t.give_coins, 'trade', p_id::text);
  perform private.notify(x, 'casino', jsonb_build_object('trade', private.casino_trade_json(t))) from unnest(array[t.from_user, t.to_user]) x where x is not null;
  return t;
end $$;

create function public.casino_offer(p_to uuid, p_give_coins int, p_give_items bigint[], p_want_coins int, p_want_items bigint[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); t private.casino_trades; n int;
begin
  p_give_coins := coalesce(p_give_coins, 0); p_want_coins := coalesce(p_want_coins, 0);
  p_give_items := array(select distinct x from unnest(p_give_items) x where x is not null); p_want_items := array(select distinct x from unnest(p_want_items) x where x is not null);
  if p_give_coins not between 0 and 1000000 or p_want_coins not between 0 and 1000000 or cardinality(p_give_items) > 12 or cardinality(p_want_items) > 12
    or p_give_coins + p_want_coins + cardinality(p_give_items) + cardinality(p_want_items) = 0 or (p_give_coins > 0 and p_want_coins > 0) then perform private.fail('invalid'); end if;
  if p_to is null or p_to = u or not exists (select 1 from private.casino_players where user_id = p_to) then perform private.fail('not_found'); end if;
  if private.blocked_between(u, p_to) then perform private.fail('casino_blocked'); end if;
  perform private.limit_or_fail('casino.offer', 10, 60);
  if (select count(*) from private.casino_trades where from_user = u and status = 'open') >= 10 then perform private.fail('casino_many_trades'); end if;
  perform 1 from private.casino_items where id = any(p_give_items) order by id for update;
  select count(*) into n from private.casino_items where id = any(p_give_items) and owner = u and trade_id is null;
  if n <> cardinality(p_give_items) or (select count(*) from private.casino_items where id = any(p_want_items) and owner = p_to) <> cardinality(p_want_items) then perform private.fail('casino_gone'); end if;
  insert into private.casino_trades (from_user, to_user, give_coins, give_items, want_coins, want_items) values (u, p_to, p_give_coins, p_give_items, p_want_coins, p_want_items) returning * into t;
  update private.casino_items set trade_id = t.id where id = any(p_give_items);
  update private.casino_players set hat = case when hat = any(p_give_items) then null else hat end, trail = case when trail = any(p_give_items) then null else trail end
    where user_id = u and (hat = any(p_give_items) or trail = any(p_give_items));
  if found then perform private.casino_tell('look', private.casino_look(u)); end if;
  perform private.casino_move(u, -p_give_coins, 'trade', t.id::text);
  perform private.notify(p_to, 'casino', jsonb_build_object('trade', private.casino_trade_json(t)));
  return jsonb_build_object('trade', private.casino_trade_json(t), 'purse', private.casino_purse(u));
end $$;

create function public.casino_answer(p_id bigint, p_yes boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); t private.casino_trades; x uuid; n int;
begin
  perform private.limit_or_fail('casino.answer', 30, 60);
  select * into t from private.casino_trades where id = p_id for update;
  if t.id is null or t.status <> 'open' or u not in (t.from_user, t.to_user) then perform private.fail('casino_gone'); end if;
  if not coalesce(p_yes, false) then t := private.casino_close_trade(p_id, case when u = t.from_user then 'withdrawn' else 'declined' end);
  else
    if u <> t.to_user or t.expires_at < now() then perform private.fail('casino_gone'); end if;
    if private.blocked_between(t.from_user, t.to_user) then perform private.fail('casino_blocked'); end if;
    perform 1 from private.casino_items where id = any(t.give_items || t.want_items) order by id for update;
    select count(*) into n from private.casino_items where (id = any(t.give_items) and owner = t.from_user and trade_id = p_id) or (id = any(t.want_items) and owner = t.to_user and trade_id is null);
    if n <> cardinality(t.give_items) + cardinality(t.want_items) then perform private.fail('casino_gone'); end if;
    perform 1 from private.casino_players where user_id in (t.from_user, t.to_user) order by user_id for update;
    update private.casino_items set owner = case when owner = t.from_user then t.to_user else t.from_user end, trade_id = null, got_at = now() where id = any(t.give_items || t.want_items);
    update private.casino_players set hat = case when hat = any(t.want_items) then null else hat end, trail = case when trail = any(t.want_items) then null else trail end where user_id = u;
    perform private.casino_move(u, t.give_coins - t.want_coins, 'trade', p_id::text);
    perform private.casino_move(t.from_user, t.want_coins, 'trade', p_id::text);
    update private.casino_trades set status = 'accepted', closed_at = now() where id = p_id returning * into t;
    foreach x in array array[t.from_user, t.to_user] loop
      perform private.notify(x, 'casino', jsonb_build_object('trade', private.casino_trade_json(t)));
      perform private.casino_tell('look', private.casino_look(x));
    end loop;
  end if;
  return private.casino_purse(u);
end $$;

-- ───────────── coming in
create function private.casino_tidy(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; k bigint := floor(extract(epoch from clock_timestamp()) / 30);
begin
  -- whatever the caller left behind is settled now; the games are locked before any purse
  perform pg_advisory_xact_lock(724001);
  perform 1 from private.casino_roulette x where round < k and number is null and exists (select 1 from private.casino_roulette_bets b where b.round = x.round and b.user_id = p_user) order by round for update;
  for r in select b.round from private.casino_roulette_bets b where b.user_id = p_user and b.won is null and b.round < k order by b.round limit 20 loop perform private.casino_settle_roulette(r.round); end loop;
  perform private.casino_turn_table();
  for r in select id from private.casino_duels where status = 'open' and at < now() - interval '3 minutes' order by id limit 20 for update skip locked loop perform private.casino_close_duel(r.id); end loop;
  for r in select id from private.casino_trades where status = 'open' and expires_at < now() and p_user in (from_user, to_user) order by id for update skip locked loop perform private.casino_close_trade(r.id, 'expired'); end loop;
  if random() < 0.02 then
    delete from private.casino_spins where at < now() - interval '30 days';
    delete from private.casino_seeds s where ended_at < now() - interval '30 days' and not exists (select 1 from private.casino_spins where seed_id = s.id);
    delete from private.casino_ledger where at < now() - interval '90 days';
    delete from private.casino_roulette x where round < k - 86400 and not exists (select 1 from private.casino_roulette_bets where round = x.round and won is null);
    delete from private.casino_blackjack where phase = 'done' and at < now() - interval '30 days';
    delete from private.casino_duels where status <> 'open' and at < now() - interval '30 days';
    delete from private.casino_trades where status <> 'open' and closed_at < now() - interval '30 days';
  end if;
end $$;

/* Everything the floor needs. The first visit takes the visitor's word that they are 18. */
create function public.casino_enter(p_adult boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require('casino.play'); k bigint; s private.casino_seeds;
begin
  perform private.limit_or_fail('casino.enter', 30, 60);
  if not exists (select 1 from private.casino_players where user_id = u) then
    if not coalesce(p_adult, false) then return jsonb_build_object('status', 'age'); end if;
    insert into private.casino_players (user_id) values (u) on conflict do nothing;
    if found then perform private.casino_move(u, 1000, 'welcome'); end if;
  end if;
  -- should two of these ever wait for each other, the next visit does it
  begin perform private.casino_tidy(u); exception when deadlock_detected then null; end;
  k := floor(extract(epoch from clock_timestamp()) / 30);
  perform private.casino_round(k);
  s := private.casino_seed(u);
  return jsonb_build_object('status', 'ok', 'now', private.casino_ms(clock_timestamp()), 'purse', private.casino_purse(u),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'key', key, 'serial', serial, 'held', trade_id is not null) order by id), '[]') from private.casino_items where owner = u),
    'shop', (select jsonb_agg(jsonb_build_object('key', key, 'kind', kind, 'name', name, 'price', price, 'supply', supply, 'made', made) order by kind, price, key) from private.casino_catalogue),
    'roulette', private.casino_roulette_json(k),
    'last', (select coalesce(jsonb_agg(number), '[]') from (select number from private.casino_roulette where number is not null order by round desc limit 12) x),
    'blackjack', private.casino_table_json(),
    'duels', (select coalesce(jsonb_agg(private.casino_duel_json(d) order by d.id), '[]') from private.casino_duels d where d.status = 'open' and (d.against is null or u in (d.a, d.against)) and not private.blocked_between(u, d.a)),
    'trades', (select coalesce(jsonb_agg(private.casino_trade_json(t) order by t.id desc), '[]') from private.casino_trades t where t.status = 'open' and u in (t.from_user, t.to_user)),
    'pot', (select hundredths / 100 from private.casino_pot),
    'fair', jsonb_build_object('hash', private.casino_hash(s.seed), 'client', s.client, 'nonce', s.nonce));
end $$;

/* The caller's own coins, newest first. */
create function public.casino_history(p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.casino_me();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'amount', amount, 'balance', balance, 'reason', reason, 'ref', ref, 'at', private.casino_ms(at)) order by id desc), '[]')
    from (select * from private.casino_ledger where user_id = u and (p_before is null or id < p_before) order by id desc limit 40) x);
end $$;

/* The caller's own finished games with everything needed to work them out again. */
create function public.casino_proofs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.casino_me();
begin
  return jsonb_build_object(
    'slots', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nonce', x.nonce, 'bet', x.bet, 'stops', x.stops, 'won', x.won, 'client', s.client, 'hash', private.casino_hash(s.seed),
        'seed', case when s.ended_at is not null then encode(s.seed, 'hex') end, 'at', private.casino_ms(x.at)) order by x.id desc), '[]')
      from (select * from private.casino_spins where user_id = u order by id desc limit 25) x join private.casino_seeds s on s.id = x.seed_id),
    'roulette', (select coalesce(jsonb_agg(jsonb_build_object('round', r.round, 'number', r.number, 'total', x.total, 'won', x.won, 'hash', private.casino_hash(r.seed), 'seed', encode(r.seed, 'hex')) order by r.round desc), '[]')
      from (select * from private.casino_roulette_bets where user_id = u and won is not null order by round desc limit 15) x join private.casino_roulette r on r.round = x.round),
    'blackjack', (select coalesce(jsonb_agg(jsonb_build_object('round', b.round, 'dealer', b.dealer, 'first', b.shoe[1:b.dealt], 'bet', x.bet, 'won', x.won, 'hash', private.casino_hash(b.seed), 'seed', encode(b.seed, 'hex')) order by b.round desc), '[]')
      from (select round, sum(bet) bet, sum(won) won from private.casino_hands where user_id = u and won is not null group by round order by round desc limit 15) x join private.casino_blackjack b on b.round = x.round),
    'duels', (select coalesce(jsonb_agg(private.casino_duel_json(d) order by d.id desc), '[]') from (select * from private.casino_duels where status = 'done' and u in (a, b) order by id desc limit 15) d));
end $$;

-- ───────────── who may listen
-- casino:floor   where everybody walks; written by the members themselves
-- casino:tables  what happens in the games; written only by the database
create or replace function private.can_use_topic(p_topic text, p_extension text, p_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_topic = 'user:' || auth.uid()::text then not p_write and private.is_active()
    when p_topic = 'presence:community' then p_extension = 'presence' and private.is_active()
    when p_topic like 'conv:%' then p_extension = 'broadcast'
      and private.in_conversation(private.as_uuid(substr(p_topic, 6)))
    when p_topic = 'casino:floor' or (p_topic = 'casino:tables' and not p_write) then private.has_permission('casino.play')
      and exists (select 1 from private.casino_players where user_id = auth.uid())
    else false end
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and p.proname like 'casino\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
