# Blob: architecture and design

An invitation-only private messaging community, running entirely on Supabase Free.

## Trust boundaries

```
browser ──(forms)──▶ Next.js server ──(shared secret)──▶ Edge Function auth-gateway ──▶ Supabase Auth
   │                    holds: publishable key,             holds: service key
   │                    gateway secret, httpOnly cookies    (injected by Supabase)
   └──(short-lived access token, in memory)──▶ PostgREST / Realtime / Storage, all behind RLS
```

- The service key never leaves Supabase. Next.js does not have it.
- The refresh token lives in an httpOnly cookie. Page scripts only ever hold the access token.
- Each account has a random `<uuid>@members.blob.invalid` identity in Supabase Auth. It is not derived
  from the username. There is no public endpoint that maps one to the other.
- Accounts can only be created through a one-time ticket: a trigger on `auth.users` rejects every
  other insert, so Supabase's own public sign-up endpoint cannot create a member.
- The browser reads tables through RLS. Every write that needs a rule (messages, groups, roles,
  invitations, moderation) goes through a `SECURITY DEFINER` function that re-checks who is calling.
- Moderators cannot browse private conversations. A report carries a copy of the one reported message, and access to its photo.
- Photos sit in a private bucket. Only people who can read the message can open them, and only its sender can attach an upload to it.
- A block works both ways and is checked in the database. The blocked person is never told.
- "Seen" is mutual: whoever turns it off doesn't see it from others either.

## Approaches considered

| | Chosen | Rejected |
|---|---|---|
| Auth broker | Edge Function | Service key in Next.js: one more place to leak it |
| Delivery | Database broadcast to one private topic per member | `postgres_changes`: evaluates RLS per subscriber per row and is limited sooner |
| Blob | One WebGL shader that adapts its resolution, no 3D library | three.js: hundreds of kilobytes for one object. SVG/CSS blur filters: costly repaints on phones |
| World | Modelled and lit in Blender, drawn by a small renderer of our own | three.js with a GLB: a big library for one still model. A video or picture: no flying, no member's light |
| Profile looks | One checked `decor` document per member, only fixed choices | Free CSS or HTML: unsafe and unreadable. A column per choice: a migration for every idea |

## How messages stay correct

- Every message carries a `rev` that grows with each change. Whatever order answers and live events arrive in, the highest `rev` wins.
- What you do shows at once as an overlay on the message, and the server's answer replaces it. Several changes can be on their way together.
- Jumping to an old message loads backwards to it. If it is too far back, the thread says so.
- With several tabs open, one speaks: sounds and notifications are given by the tab that gets there first.

## The casino

- It is a place in the world, not a page over it: an island above the valley (`art/casino.py` models it, `components/casino/scene.ts` moves it). Entering makes the
  Blob let go of the conversations, shrink to a drop and leap; the camera follows it up, and it lands as the member's own avatar. Leaving runs the other way.
- **Coins move in one place**, `private.casino_move`, which writes a ledger line with every change. The tests compare the ledger with every balance after each game.
- **Results** come from `private.casino_draw`: HMAC-SHA256 over a secret seed, with rejection sampling so no number is favoured. The seed's SHA-256 is shown before
  the bet and the seed after it. `lib/casino/fair.ts` repeats the same steps in the browser, and a test compares the two. Members mix their own words into their slot seed.
- **Shared tables run on the clock, without a server process.** A roulette round is `floor(time / 30 s)`. Whoever asks first after a phase ends settles it,
  under a lock, so it is settled once. A round nobody watches costs nothing.
- **The comet** is one flight for everyone, also on the clock: 8 seconds to get on, then its height is `e ^ (0.16 × seconds)` until a burst fixed before anyone boards.
  The server's clock decides when a jump counts. A height chosen beforehand pays as soon as it is passed, whoever asks.
- **The crystal cave** draws all its bombs before the first tile. An open cave stays in the database, so a reload doesn't lose it, and the seed can't be renewed while one is open.
- **The prize** is counted in the database: 5 minutes since the last one, 20 coins and 5 more each time that day. The button only shows the time.
- **Sound** is one palette made in the browser (`components/casino/sound.ts`), in lanes with room for a few voices each. A new sound replaces an old one in its
  lane, a great win makes the others step back, and `tests/casino/sound.test.ts` checks this and the volume.
- **Great wins** shake the whole world, not only the casino: `world.boom` sends a shock wave through the valley and the sky. A loss, or less than the bet back, is never celebrated.
- **The lens** (`components/world/lens.ts`) is one last pass over the finished picture: colour grading, warps, motion blur and tilt. It is skipped while the valley is
  quiet, so the chat pays nothing for it. `components/casino/mood.ts` holds the light of every game. A win warms the picture; a loss only cools it, and a test keeps it so.
- **Movement** has rules of its own in `moves.ts`, without drawing or sound, so they can be tested: quick turns on the ground and slow ones in the air, a run that builds up,
  a jump that still counts a moment too early or too late, one more jump and one dash per flight, and walls that carry a runner for about two seconds. Others are told when
  somebody leaves the ground, turns over, catches a wall or slides (`h` in a step); between those messages every browser works out the flight itself.
- **First person** hangs arms and weapon from the camera instead of the hips. Tables, great moves, great wins and being knocked down keep their own cameras. The mouse is held
  while nothing else needs it. Sway, leaning and the wider view follow "Wild camera" and reduced motion.
- **Shakes** are a tremble that grows with the square of the hit, plus a push that springs back. The controls never shake, so they stay readable. "Wild camera" off, or
  reduced motion, leaves the colours and removes warps, blur and shakes.
- **The purse on screen waits** for the reels, the ball and the cards. The newest balance is kept as it arrives and shown when the animation ends.
- **Movement** goes from browser to browser over one private channel and is cosmetic. Tables and results are broadcast by the database, on a channel browsers can't write to.
- **The figures** are six characters made by `art/cast.py` in Blender, one file of 290 to 410 KB each in `public/cast`, loaded only when someone wears it. `cast.ts` colours them with
  the member's own aura and sews on scarves, capes and tails that move. Until a file arrives, a simple block figure stands in. Who hasn't chosen gets one from their id (`lib/figures.ts`).
- They move on a skeleton in code (`figure.ts` poses and clips, `body.ts` movement and drawing). A run is two held poses; for a moment between them the limbs
  are gone and torn streaks stand in their place.
- **The angel** in the sky (`angel.ts`, modelled by `art/angel.py`, 944 KB, loaded with the casino) looks at the own player on every screen, or at whoever wins big. Its wheels lean so far that
  they never hide the eye. It takes no part in any game. With reduced motion only its eye moves.
- **Play fights** (`arms.ts` rules, `fight.ts`, `fight-shaders.ts`) also go from browser to browser. The one who strikes says so; the one who is struck decides what it did to them and
  reports their own life. Messages are checked and limited in rate. They never touch the database or any coins.
- **The theme** (`music.ts`) is written as notes and played by oscillators: no file, no licence. It builds during the flight and drops at the landing.
- **The game look** (`app/game.css`) hangs on `<html data-game>`, set only on the floor: cut violet plates, gold for what you do, pink for the fight, ice for power. The chat keeps its own look.
- A trade sets aside what is offered at once. Accepting swaps both sides in one transaction. Coins can go one way only in a trade: trading coins for coins makes no sense.

## Visual language

**People are the colour.** The list is plain paper. Whoever you open fills the room with their colour, and stands in it.

- With nothing open, everyone you talk with stands in a panel of their own colour (`chat/home.tsx`). Who wrote says it in a speech bubble; who is away sits. On a phone this is a strip above the list.
- In a conversation (`chat/company.tsx`) the other person types when they type, listens while you write and reacts to what a message says (`lib/chat/feel.ts`). They add nothing a screen reader needs, so they are hidden from it.
- `.toned` is a flat deep colour for white letters; `.room` retints every token inside it. Both start from `--core` and `--edge` (`lib/tone.ts`). There are no glows and no glass behind words.
- All figures in the forum share one hidden WebGL canvas (`figures/stand.ts`) and are copied into plain ones. Only visible ones are drawn. With reduced motion they stand still; without WebGL2 they are left out.
- Light: paper `#F1F0F3`, side `#F9F8FA`, raised white, fill `#5C2A8C`. Dark: paper `#121114`, side `#161519`, raised `#1A191D`, fill `#5D3A8C`.
- Talk, settings and the control room share the same frame (`data-sheet`), so moving between them feels like one place.
- Pictures are flat in lists. A member's aura and ring only show from 72 px up, where someone is looking at a person and not at a list.
- The world: a valley of floating islands (`components/world`), one 960 KB file made by `art/world.py`. Blender bakes light by day, light by night and how much of the
  member's own aura reaches each point. The sky is computed. Dark theme is night, light theme is day. A veil of paper lies over it and lifts only for a visit: a profile, the
  World tab in settings, the casino. Under the veil it does not draw, and the page loads without waiting for it. It lowers its resolution when frames get slow, stands still
  with reduced motion, and falls back to a plain sky without WebGL2.
- Type: one variable family with a width and roundness axis. Names, greetings and the wordmark stretch wide; everything you read stays normal.
- Profiles: opening one lifts the veil and the camera flies to the place and sky that person chose. A profile can have a ring, a companion (`art/buddies.py`), its own
  letters, weather and a second colour. The lists are in `src/lib/decor.ts` and in `private.valid_decor`, and a test keeps them equal.
