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
- Moderators cannot browse private conversations. A report carries a copy of the one reported message.

## Approaches considered

| | Chosen | Rejected |
|---|---|---|
| Auth broker | Edge Function | Service key in Next.js: one more place to leak it |
| Delivery | Database broadcast to one private topic per member | `postgres_changes`: evaluates RLS per subscriber per row and is limited sooner |
| Blob | One small WebGL shader at reduced resolution | SVG/CSS blur filters: costly repaints on phones |

## Visual language

The references show violet light with no edge, and the same light stretched to hold a word.
So in Blob **light is the container**: whatever has your attention is held by the glow.

- Colour: violet `#B400FF`, magenta `#FF3DCB`, deep `#5A009E`, ink `#1E0638`, paper `#FFFFFF`, night `#0E0317`.
- Type: one variable family with a width and roundness axis, so words can stretch like the Blob does.
- The Blob is one persistent object that moves between places: it blooms after sign-in, sits behind the
  composer in a conversation, swells when you send, ripples when someone types.
- It is absent before sign-in. The entrance is the first time you see it.
