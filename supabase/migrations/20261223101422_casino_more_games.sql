-- The casino grows: a prize every five minutes, and four more games.
--   Star drop      a star falls through twelve rows of pegs
--   Lucky wheel    forty-nine fields, five symbols to bet on
--   Crystal cave   twenty-five stones, some of them bombs; stop whenever you like
--   Comet          one rocket for everyone; whoever jumps off before it bursts is paid what it had reached
-- Coins still move only through private.casino_move, and every result comes out of private.casino_draw.

alter table private.casino_players
  add column gift_at timestamptz not null default now() + interval '5 minutes',
  add column gift_on date not null default current_date,
  add column gift_step int not null default 0;

-- Star drop, wheel and cave. `won` is null while a cave is still open; `result` is the way of the star, the field, or the stones turned over.
create table private.casino_plays (
  id bigint generated always as identity primary key, user_id uuid not null references public.profiles on delete cascade,
  seed_id bigint not null references private.casino_seeds on delete cascade, nonce int not null,
  game text not null check (game in ('plinko','wheel','mines')), bet int not null, pick int not null, result int[] not null default '{}', won bigint, at timestamptz not null default now()
);
create index on private.casino_plays (user_id, id desc);
create index on private.casino_plays (seed_id);
create unique index on private.casino_plays (user_id) where won is null;
-- `crash` is a secret until `over`: hundredths of the stake.
create table private.casino_rockets (
  round bigint generated always as identity primary key, seed bytea not null, crash int not null default 100, flies_at timestamptz not null, over boolean not null default false
);
create table private.casino_rides (
  round bigint not null references private.casino_rockets on delete cascade, user_id uuid not null references public.profiles on delete cascade,
  bet int not null, auto int not null, out int, won bigint, at timestamptz not null default clock_timestamp(), primary key (round, user_id)
);
create index on private.casino_rides (user_id, round desc);

do $$ declare t text; begin
  foreach t in array array['plays','rockets','rides'] loop
    execute format('alter table private.casino_%s enable row level security', t);
    execute format('revoke all on private.casino_%s from public, anon, authenticated', t);
  end loop;
end $$;

-- ───────────── the prize every five minutes
/* Each one is larger than the last. The row starts again with the new day (UTC), never because somebody was away. */
create function private.casino_gift_coins(p_step int) returns int language sql immutable set search_path = '' as $$ select 20 + 5 * p_step $$;

create or replace function private.casino_purse(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('coins', p.coins, 'hat', p.hat, 'trail', p.trail, 'streak', case when p.daily_on >= current_date - 1 then p.streak else 0 end,
    'daily', p.daily_on is distinct from current_date, 'sip_at', private.casino_ms(p.sip_at + interval '30 minutes'),
    'gift', jsonb_build_object('at', private.casino_ms(p.gift_at), 'coins', private.casino_gift_coins(case when p.gift_on = current_date then p.gift_step else 0 end)),
    'net', case when p.day = current_date then p.day_net else 0 end,
    'limit', case when p.next_limit_on <= current_date then p.next_limit else p.loss_limit end,
    'next_limit', case when p.next_limit_on > current_date then p.next_limit end,
    'break_until', case when p.break_until > now() then private.casino_ms(p.break_until) end)
  from private.casino_players p where p.user_id = p_user
$$;

create function public.casino_gift() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); p private.casino_players; n int;
begin
  perform private.limit_or_fail('casino.gift', 10, 60);
  select * into p from private.casino_players where user_id = u for update;
  if p.gift_at > clock_timestamp() then perform private.fail('casino_early', private.casino_ms(p.gift_at)::text); end if;
  if p.gift_on <> current_date then p.gift_step := 0; end if;
  n := private.casino_gift_coins(p.gift_step);
  update private.casino_players set gift_at = clock_timestamp() + interval '5 minutes', gift_on = current_date, gift_step = p.gift_step + 1 where user_id = u;
  perform private.casino_move(u, n, 'gift');
  return jsonb_build_object('got', n, 'purse', private.casino_purse(u));
end $$;

-- ───────────── games for one
/* Takes the stake and the next number of the player's own seed. */
create function private.casino_play(p_user uuid, p_game text, p_bet int) returns private.casino_seeds
language plpgsql security definer set search_path = '' as $$
declare s private.casino_seeds;
begin
  if p_bet is null or p_bet < 10 or p_bet > 500 or p_bet % 5 <> 0 then perform private.fail('invalid'); end if;
  perform private.casino_stake(p_user, p_bet, p_game);
  perform private.casino_seed(p_user);
  update private.casino_seeds set nonce = nonce + 1 where user_id = p_user and ended_at is null returning * into s;
  return s;
end $$;
/* Lets the whole floor know about a win of ten times the stake or more. */
create function private.casino_cheer(p_user uuid, p_game text, p_bet bigint, p_won bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_won >= p_bet * 10 then
    perform private.casino_tell('win', jsonb_build_object('user', p_user, 'game', p_game, 'won', p_won, 'bet', p_bet, 'pot', (select hundredths / 100 from private.casino_pot)));
  end if;
end $$;

/* What the thirteen cups pay, in hundredths of the stake: gentle, lively, wild. */
create function private.casino_cup(p_risk int, p_cup int) returns int language sql immutable set search_path = '' as $$
  select ((array[array[1000,300,200,160,100,100,40], array[3200,1000,400,200,120,60,20], array[20000,2400,800,200,60,20,20]])[p_risk + 1 : p_risk + 1][least(p_cup, 12 - p_cup) + 1 : least(p_cup, 12 - p_cup) + 1])[1][1]
$$;
create function public.casino_plinko(p_bet int, p_risk int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); s private.casino_seeds; v_way int[]; v_won bigint;
begin
  if p_risk is null or p_risk not between 0 and 2 then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('casino.plinko', 50, 60);
  s := private.casino_play(u, 'plinko', p_bet);
  v_way := private.casino_draw(s.seed, 'plinko:' || s.client || ':' || s.nonce, array_fill(2, array[12]));
  v_won := p_bet::bigint * private.casino_cup(p_risk, (select sum(x)::int from unnest(v_way) x)) / 100;
  insert into private.casino_plays (user_id, seed_id, nonce, game, bet, pick, result, won) values (u, s.id, s.nonce, 'plinko', p_bet, p_risk, v_way, v_won);
  perform private.casino_move(u, v_won, 'plinko', s.id || ':' || s.nonce, true);
  perform private.casino_cheer(u, 'plinko', p_bet, v_won);
  return jsonb_build_object('way', v_way, 'won', v_won, 'nonce', s.nonce, 'purse', private.casino_purse(u));
end $$;

/* The fields in order. 6 leaf, 1 moon, 2 star, 3 crystal, 0 blob, 9 nothing. Fields times pay is 48 for every symbol, so all are equally good. */
create function private.casino_field(p_at int) returns int language sql immutable set search_path = '' as $$ select substr('6162616361696162616261636160616961626162616362691', p_at + 1, 1)::int $$;
create function private.casino_field_pays(p_symbol int) returns int language sql immutable set search_path = '' as $$ select case p_symbol when 6 then 2 when 1 then 4 when 2 then 8 when 3 then 16 when 0 then 48 end $$;
create function public.casino_wheel(p_bet int, p_pick int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); s private.casino_seeds; v_at int; v_won bigint;
begin
  if p_pick is null or private.casino_field_pays(p_pick) is null then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('casino.wheel', 40, 60);
  s := private.casino_play(u, 'wheel', p_bet);
  v_at := (private.casino_draw(s.seed, 'wheel:' || s.client || ':' || s.nonce, array[49]))[1];
  v_won := case when private.casino_field(v_at) = p_pick then p_bet::bigint * private.casino_field_pays(p_pick) else 0 end;
  insert into private.casino_plays (user_id, seed_id, nonce, game, bet, pick, result, won) values (u, s.id, s.nonce, 'wheel', p_bet, p_pick, array[v_at], v_won);
  perform private.casino_move(u, v_won, 'wheel', s.id || ':' || s.nonce, true);
  perform private.casino_cheer(u, 'wheel', p_bet, v_won);
  return jsonb_build_object('at', v_at, 'won', v_won, 'nonce', s.nonce, 'purse', private.casino_purse(u));
end $$;

-- ───────────── the crystal cave
create function private.casino_choose(n int, k int) returns bigint
language plpgsql immutable set search_path = '' as $$
declare v bigint := 1; i int;
begin
  if k > n then return 0; end if;
  for i in 1..k loop v := v * (n - k + i) / i; end loop;
  return v;
end $$;
/* What k crystals among so many bombs are worth, in hundredths: 98 % of the odds against finding them. */
create function private.casino_cave_pays(p_bombs int, p_found int) returns int language sql immutable set search_path = '' as $$
  select case when p_found = 0 then 100 when p_found > 25 - p_bombs then null else least(98 * private.casino_choose(25, p_found) / private.casino_choose(25 - p_bombs, p_found), 2000000000)::int end
$$;
/* Where the bombs lie: the first cards of a shuffled pack of 25. */
create function private.casino_bombs(p_seed bytea, p_client text, p_nonce int, p_bombs int) returns int[]
language plpgsql immutable set search_path = '' as $$
declare t int[] := array(select generate_series(0, 24)); d int[]; i int; x int;
begin
  d := private.casino_draw(p_seed, 'mines:' || p_client || ':' || p_nonce, array(select 25 - g from generate_series(0, p_bombs - 1) g));
  for i in 1..p_bombs loop x := t[i]; t[i] := t[i + d[i]]; t[i + d[i]] := x; end loop;
  return t[1:p_bombs];
end $$;
/* The bombs are shown only once the game is over. */
create function private.casino_mines_json(m private.casino_plays) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'bet', m.bet, 'bombs', m.pick, 'found', m.result, 'nonce', m.nonce, 'won', m.won,
    'lie', case when m.won is not null then (select private.casino_bombs(s.seed, s.client, m.nonce, m.pick) from private.casino_seeds s where s.id = m.seed_id) end)
$$;
create function private.casino_mines_end(p_id bigint, p_won bigint) returns private.casino_plays
language plpgsql security definer set search_path = '' as $$
declare m private.casino_plays;
begin
  update private.casino_plays set won = p_won where id = p_id and won is null returning * into m;
  perform private.casino_move(m.user_id, p_won, 'mines', m.seed_id || ':' || m.nonce, true);
  perform private.casino_cheer(m.user_id, 'mines', m.bet, p_won);
  return m;
end $$;
create function public.casino_mines_start(p_bet int, p_bombs int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); s private.casino_seeds; m private.casino_plays;
begin
  if p_bombs is null or p_bombs not between 1 and 20 then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('casino.mines', 30, 60);
  perform 1 from private.casino_players where user_id = u for update;
  if exists (select 1 from private.casino_plays where user_id = u and won is null) then perform private.fail('casino_open'); end if;
  s := private.casino_play(u, 'mines', p_bet);
  insert into private.casino_plays (user_id, seed_id, nonce, game, bet, pick) values (u, s.id, s.nonce, 'mines', p_bet, p_bombs) returning * into m;
  return jsonb_build_object('game', private.casino_mines_json(m), 'purse', private.casino_purse(u));
end $$;
create function public.casino_mines_open(p_id bigint, p_tile int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); m private.casino_plays; s private.casino_seeds; k int;
begin
  if p_tile is null or p_tile not between 0 and 24 then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('casino.dig', 150, 60);
  select * into m from private.casino_plays where id = p_id and user_id = u and game = 'mines' for update;
  if m.id is null then perform private.fail('not_found'); end if;
  if m.won is not null or p_tile = any (m.result) then perform private.fail('casino_late'); end if;
  select * into s from private.casino_seeds where id = m.seed_id;
  update private.casino_plays set result = result || p_tile where id = m.id returning * into m;
  k := cardinality(m.result);
  if p_tile = any (private.casino_bombs(s.seed, s.client, m.nonce, m.pick)) then m := private.casino_mines_end(m.id, 0);
  -- it ends by itself when nothing is left to find, or when one more would be worth over a thousand stakes
  elsif coalesce(private.casino_cave_pays(m.pick, k + 1), 2000000000) > 100000 then m := private.casino_mines_end(m.id, m.bet::bigint * private.casino_cave_pays(m.pick, k) / 100); end if;
  return jsonb_build_object('game', private.casino_mines_json(m), 'purse', private.casino_purse(u));
end $$;
create function public.casino_mines_take(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); m private.casino_plays;
begin
  select * into m from private.casino_plays where id = p_id and user_id = u and game = 'mines' for update;
  if m.id is null then perform private.fail('not_found'); end if;
  if m.won is not null or cardinality(m.result) = 0 then perform private.fail('casino_late'); end if;
  m := private.casino_mines_end(m.id, m.bet::bigint * private.casino_cave_pays(m.pick, cardinality(m.result)) / 100);
  return jsonb_build_object('game', private.casino_mines_json(m), 'purse', private.casino_purse(u));
end $$;

-- ───────────── the comet
/* It climbs to 100 · e^(0.16 · seconds) hundredths. Where it bursts is drawn before anyone bets: at least x with a chance of 98 / x,
   so leaving at any height is worth the same. At a hundred times the stake everyone still on board is paid. */
create function private.casino_crash(p_seed bytea, p_round bigint) returns int language sql immutable set search_path = '' as $$
  select least(10000, greatest(100, 98000000 / (1000000 - (private.casino_draw(p_seed, 'rocket:' || p_round, array[1000000]))[1])))
$$;
create function private.casino_climb(p_crash int) returns interval language sql immutable set search_path = '' as $$ select make_interval(secs => ln(p_crash / 100.0::float8) / 0.16) $$;
create function private.casino_rocket_json(r private.casino_rockets) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('round', r.round, 'hash', private.casino_hash(r.seed), 'flies_at', private.casino_ms(r.flies_at),
    'crash', case when r.over then r.crash end, 'seed', case when r.over then encode(r.seed, 'hex') end,
    'rides', (select coalesce(jsonb_agg(jsonb_build_object('user', x.user_id, 'bet', x.bet, 'out', x.out, 'won', x.won) order by x.at), '[]') from private.casino_rides x where x.round = r.round))
$$;
/* Pays those who had said when to leave, and closes the round, if it has burst by now. Whoever asks first does this for all. */
create function private.casino_rocket_settle() returns private.casino_rockets
language plpgsql security definer set search_path = '' as $$
declare r private.casino_rockets; x record;
begin
  select * into r from private.casino_rockets order by round desc limit 1;
  if r.round is null or r.over or clock_timestamp() < r.flies_at + private.casino_climb(r.crash) then return r; end if;
  select * into r from private.casino_rockets where round = r.round for update;
  if r.over then return r; end if;
  for x in select * from private.casino_rides where round = r.round and won is null order by user_id for update loop
    if x.auto <= r.crash and r.crash > 100 then
      update private.casino_rides set out = x.auto, won = x.bet::bigint * x.auto / 100 where round = r.round and user_id = x.user_id;
      perform private.casino_move(x.user_id, x.bet::bigint * x.auto / 100, 'rocket', r.round::text, true);
      perform private.casino_cheer(x.user_id, 'rocket', x.bet, x.bet::bigint * x.auto / 100);
    else update private.casino_rides set won = 0 where round = r.round and user_id = x.user_id; end if;
  end loop;
  update private.casino_rockets set over = true where round = r.round returning * into r;
  if exists (select 1 from private.casino_rides where round = r.round) then perform private.casino_tell('rocket', private.casino_rocket_json(r)); end if;
  return r;
end $$;
/* The round being played. Four seconds after a burst the next one opens, for eight seconds, if somebody asks. */
create function private.casino_rocket_now() returns private.casino_rockets
language plpgsql security definer set search_path = '' as $$
declare r private.casino_rockets := private.casino_rocket_settle();
begin
  if r.round is not null and (not r.over or clock_timestamp() < r.flies_at + private.casino_climb(r.crash) + interval '4 seconds') then return r; end if;
  perform pg_advisory_xact_lock(724002);
  if exists (select 1 from private.casino_rockets where round > coalesce(r.round, 0)) then select * into r from private.casino_rockets order by round desc limit 1; return r; end if;
  insert into private.casino_rockets (seed, flies_at) values (extensions.gen_random_bytes(32), clock_timestamp() + interval '8 seconds') returning * into r;
  update private.casino_rockets set crash = private.casino_crash(r.seed, r.round) where round = r.round returning * into r;
  return r;
end $$;
/* Lets somebody off, now or, with `p_auto`, only if the height they had chosen is behind them. The clock of the database decides whether it was in time. */
create function private.casino_jump(p_user uuid, p_round bigint, p_auto boolean) returns private.casino_rockets
language plpgsql security definer set search_path = '' as $$
declare r private.casino_rockets; x private.casino_rides; t timestamptz; v int;
begin
  select * into r from private.casino_rockets where round = p_round for update;
  select * into x from private.casino_rides where round = p_round and user_id = p_user for update;
  if x.round is null then perform private.fail('not_found'); end if;
  t := clock_timestamp();
  if t < r.flies_at then perform private.fail('casino_late'); end if;
  if x.won is null and not r.over and t < r.flies_at + private.casino_climb(r.crash) then
    v := least(r.crash, floor(100 * exp(0.16 * extract(epoch from t - r.flies_at)::float8))::int);
    if v >= x.auto then v := x.auto; elsif p_auto then return r; end if;
    update private.casino_rides set out = v, won = x.bet::bigint * v / 100 where round = p_round and user_id = p_user;
    perform private.casino_move(p_user, x.bet::bigint * v / 100, 'rocket', p_round::text, true);
    perform private.casino_cheer(p_user, 'rocket', x.bet, x.bet::bigint * v / 100);
    perform private.casino_tell('rocket', private.casino_rocket_json(r));
    return r;
  end if;
  return private.casino_rocket_settle();
end $$;
create function public.casino_rocket() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); r private.casino_rockets;
begin
  perform private.limit_or_fail('casino.rocket', 150, 60);
  r := private.casino_rocket_now();
  if not r.over and exists (select 1 from private.casino_rides where round = r.round and user_id = u and won is null and clock_timestamp() >= r.flies_at + private.casino_climb(auto)) then r := private.casino_jump(u, r.round, true); end if;
  return jsonb_build_object('rocket', private.casino_rocket_json(r), 'now', private.casino_ms(clock_timestamp()), 'purse', private.casino_purse(u));
end $$;
create function public.casino_rocket_bet(p_round bigint, p_bet int, p_auto int default 10000) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); r private.casino_rockets;
begin
  if p_bet is null or p_bet < 10 or p_bet > 500 or p_bet % 5 <> 0 or p_auto is null or p_auto not between 101 and 10000 then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('casino.ride', 20, 60);
  select * into r from private.casino_rockets where round = p_round for update;
  if r.round is null or r.over or clock_timestamp() >= r.flies_at then perform private.fail('casino_closed'); end if;
  if exists (select 1 from private.casino_rides where round = p_round and user_id = u) then perform private.fail('casino_late'); end if;
  perform private.casino_stake(u, p_bet, 'rocket', p_round::text);
  insert into private.casino_rides (round, user_id, bet, auto) values (p_round, u, p_bet, p_auto);
  perform private.casino_tell('rocket', private.casino_rocket_json(r));
  return jsonb_build_object('rocket', private.casino_rocket_json(r), 'now', private.casino_ms(clock_timestamp()), 'purse', private.casino_purse(u));
end $$;
create function public.casino_rocket_out(p_round bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); r private.casino_rockets;
begin
  perform private.limit_or_fail('casino.jump', 40, 60);
  r := private.casino_jump(u, p_round, false);
  return jsonb_build_object('rocket', private.casino_rocket_json(r), 'now', private.casino_ms(clock_timestamp()), 'purse', private.casino_purse(u));
end $$;

-- ───────────── what was there before and now knows about the new games
create or replace function public.casino_spin(p_bet int) returns jsonb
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
    perform private.casino_tell('win', jsonb_build_object('user', u, 'game', case when v_jackpot > 0 then 'jackpot' else 'slots' end, 'won', v_won + v_jackpot, 'bet', p_bet, 'pot', v_pot / 100));
  end if;
  return jsonb_build_object('stops', v_stops, 'won', v_won + v_jackpot, 'jackpot', v_jackpot, 'nonce', s.nonce, 'pot', v_pot / 100, 'purse', private.casino_purse(u));
end $$;

create or replace function public.casino_reseed(p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.casino_me(); s private.casino_seeds; n private.casino_seeds;
begin
  if p_client is null or p_client !~ '^[A-Za-z0-9_-]{1,64}$' then perform private.fail('invalid'); end if;
  perform private.limit_or_fail('casino.seed', 10, 60);
  -- the seed would show where the bombs lie; a cave opened at this very moment is waited for
  perform 1 from private.casino_players where user_id = u for update;
  if exists (select 1 from private.casino_plays where user_id = u and won is null) then perform private.fail('casino_open'); end if;
  perform private.casino_seed(u);
  update private.casino_seeds set ended_at = clock_timestamp() where user_id = u and ended_at is null returning * into s;
  insert into private.casino_seeds (user_id, seed, client) values (u, extensions.gen_random_bytes(32), p_client) returning * into n;
  return jsonb_build_object('old', jsonb_build_object('seed', encode(s.seed, 'hex'), 'hash', private.casino_hash(s.seed), 'client', s.client, 'nonce', s.nonce),
    'now', jsonb_build_object('hash', private.casino_hash(n.seed), 'client', n.client, 'nonce', 0));
end $$;

create or replace function private.casino_tidy(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; k bigint := floor(extract(epoch from clock_timestamp()) / 30);
begin
  -- whatever the caller left behind is settled now; the games are locked before any purse
  perform pg_advisory_xact_lock(724001);
  perform 1 from private.casino_roulette x where round < k and number is null and exists (select 1 from private.casino_roulette_bets b where b.round = x.round and b.user_id = p_user) order by round for update;
  for r in select b.round from private.casino_roulette_bets b where b.user_id = p_user and b.won is null and b.round < k order by b.round limit 20 loop perform private.casino_settle_roulette(r.round); end loop;
  perform private.casino_turn_table();
  perform private.casino_rocket_settle();
  for r in select id from private.casino_duels where status = 'open' and at < now() - interval '3 minutes' order by id limit 20 for update skip locked loop perform private.casino_close_duel(r.id); end loop;
  for r in select id from private.casino_trades where status = 'open' and expires_at < now() and p_user in (from_user, to_user) order by id for update skip locked loop perform private.casino_close_trade(r.id, 'expired'); end loop;
  if random() < 0.02 then
    delete from private.casino_spins where at < now() - interval '30 days';
    delete from private.casino_plays where won is not null and at < now() - interval '30 days';
    delete from private.casino_seeds s where ended_at < now() - interval '30 days' and not exists (select 1 from private.casino_spins where seed_id = s.id) and not exists (select 1 from private.casino_plays where seed_id = s.id);
    delete from private.casino_rockets x where over and flies_at < now() - interval '30 days';
    delete from private.casino_ledger where at < now() - interval '90 days';
    delete from private.casino_roulette x where round < k - 86400 and not exists (select 1 from private.casino_roulette_bets where round = x.round and won is null);
    delete from private.casino_blackjack where phase = 'done' and at < now() - interval '30 days';
    delete from private.casino_duels where status <> 'open' and at < now() - interval '30 days';
    delete from private.casino_trades where status <> 'open' and closed_at < now() - interval '30 days';
  end if;
end $$;

create or replace function public.casino_enter(p_adult boolean default false) returns jsonb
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
    'mines', (select private.casino_mines_json(m) from private.casino_plays m where m.user_id = u and m.won is null),
    'rocket', (select private.casino_rocket_json(r) from private.casino_rockets r order by r.round desc limit 1),
    'bursts', (select coalesce(jsonb_agg(crash), '[]') from (select crash from private.casino_rockets where over order by round desc limit 12) x),
    'pot', (select hundredths / 100 from private.casino_pot),
    'fair', jsonb_build_object('hash', private.casino_hash(s.seed), 'client', s.client, 'nonce', s.nonce));
end $$;

create or replace function public.casino_proofs() returns jsonb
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
    'plays', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'game', x.game, 'nonce', x.nonce, 'bet', x.bet, 'pick', x.pick, 'result', x.result, 'won', x.won, 'client', s.client, 'hash', private.casino_hash(s.seed),
        'seed', case when s.ended_at is not null then encode(s.seed, 'hex') end) order by x.id desc), '[]')
      from (select * from (select *, row_number() over (partition by game order by id desc) nth from private.casino_plays where user_id = u and won is not null) y where nth <= 20) x join private.casino_seeds s on s.id = x.seed_id),
    'rockets', (select coalesce(jsonb_agg(jsonb_build_object('round', r.round, 'crash', r.crash, 'bet', x.bet, 'out', x.out, 'won', x.won, 'hash', private.casino_hash(r.seed), 'seed', encode(r.seed, 'hex')) order by r.round desc), '[]')
      from (select * from private.casino_rides where user_id = u and won is not null order by round desc limit 20) x join private.casino_rockets r on r.round = x.round and r.over),
    'duels', (select coalesce(jsonb_agg(private.casino_duel_json(d) order by d.id desc), '[]') from (select * from private.casino_duels where status = 'done' and u in (a, b) order by id desc limit 15) d));
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and p.proname like 'casino\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
