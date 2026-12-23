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
| Blob | One WebGL shader that adapts its resolution, no 3D library | three.js: hundreds of kilobytes for one object. SVG/CSS blur filters: costly repaints on phones |

## Visual language

The references show violet light, and the same light stretched to hold a word. Here that light has a body.
So in Blob **light is the container**: whatever has your attention is held by the glow.

- Colour: violet `#B400FF`, magenta `#FF3DCB`, deep `#5A009E`, ink `#1E0638`, paper `#FFFFFF`, night `#0E0317`.
- The body: the whole interface lies inside the Blob. One shader (`blob/shader.ts`) draws a single thick-walled body whose chambers are the
  `<Cell>`s of the page (`blob/vessel.tsx`), measured every frame. A new chamber divides from its parent, a closed one is absorbed, and a neck ties the
  open conversation to its row. The four sides of a chamber are separate springs, so the leading side runs ahead. With no chamber, or no WebGL, the body
  fills the page: words are never left outside it. Running text never bends with the body. With reduced motion the shape changes without travelling.
- Colour: `--body` is the inside, derived from the member's aura and dark enough for white text. Own messages and main buttons are drops of light,
  hollows (fields, other people's messages) are darker than the body. Light and dark change the room outside and how brightly the body burns.
- The body is also on the sign-in page, on the owner's request to have the whole interface inside it. It swallows the page after signing in.
- Type: one variable family with a width and roundness axis, so words can stretch like the Blob does.
- The Blob is one persistent object: it never unmounts between pages, it only changes shape. It opens around the conversations after sign-in.
