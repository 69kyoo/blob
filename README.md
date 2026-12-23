# Blob

A private messaging community you can only enter by invitation. Next.js in front, Supabase Free behind.

How it is put together and why: [docs/DESIGN.md](docs/DESIGN.md).

## What members can do

- Write one to one and in groups: replies, edits, deletion, mentions with `@`, `*bold*`, `_italic_`, `~struck~` and `` `code` ``.
- React with any emoji, send photos, pin messages, see who has read them.
- Search every conversation, or one, and jump to the message found.
- Keep chats at the top, mute them, block people, choose sounds and notifications per device.
- Choose one of six 3D characters. It stands in the chat for you, reacts to messages, and plays for you in the casino.
- Dress up a profile, and use everything with a keyboard, a screen reader, reduced motion, in light or dark.

- Fly up to the casino on the island above the valley and play together in 3D: slots, a comet everyone rides at once, a lucky wheel, a star drop, a crystal cave, roulette, blackjack, dice against each other. An angel of golden wheels and six wings watches from the sky.
  Run, jump, wave, dress up in the hat shop, trade coins, hats and trails, and knock each other over for fun with four play weapons.

People with the right permissions also get a control room: members, invitations, roles, reports, an announcement for everyone and
a log nobody can edit.

## Run it

```
npm install
npm run dev
```

`.env.local` needs the three values described in [.env.example](.env.example).

## Connect a new Supabase project

1. **Database.** Run the files in `supabase/migrations` in order, with `npx supabase link` and `npx supabase db push`,
   or by pasting them into the SQL editor.
2. **Gateway.** `npx supabase functions deploy auth-gateway --no-verify-jwt`. It checks its own secret, so Supabase's
   JWT check is off. It needs no configuration: Supabase supplies the service key to it.
3. **Shared secret.** `node scripts/gateway-secret.mjs` writes the secret to `.env.local` and prints one line of SQL
   holding its hash. Run that line in the SQL editor.
4. **First owner.** In the SQL editor run `select private.bootstrap_owner_invitation();` and join at `/enter` with
   the code. It works until an owner exists, then never again.

## Settings only you can change, in the Supabase dashboard

| Where | Setting | Why |
|---|---|---|
| Authentication → Sign In / Providers | Turn off "Allow new users to sign up" | The database already refuses uninvited accounts. This stops the attempts earlier. |
| Realtime → Settings | Turn off "Allow public access" | Blob only uses private channels. This stops strangers from opening their own channels on your quota. |
| Authentication → Rate Limits | Raise the sign-in limit if many people sign in at once | All sign-ins reach Supabase Auth from one address, the gateway, in bursts of up to 30. Blob applies its own limits per person and address first. |

## Deploying the website

Any Node host works. Set the three environment variables there. The host must set `x-real-ip` or overwrite
`x-forwarded-for`, as Vercel does; otherwise visitors could fake the address used for sign-in limits.
Vercel's free Hobby plan is for non-commercial use only.

## The casino

- **Coins are play money.** They can't be bought, sold or cashed out, and nothing in the code can do so. Everyone starts with 1,000; the fountain
  gives 200 a day, more for every day in a row, up to 500. A small prize waits every 5 minutes: 20 coins, then 5 more each time, starting over each
  day (UTC). Before you connect any real money to it, talk to a lawyer: that would make it real gambling.
- **It is not certified.** Only an accredited testing lab can certify a gambling game. What it does have: results decided in the database and never in the
  browser, a fingerprint of every seed shown before the bet and a button that works each result out again, published returns, an 18+ question,
  a daily loss limit (1,000 to begin with; lower counts at once, higher from tomorrow), breaks nobody can undo early, a reminder every 45 minutes, and no autoplay.
- **What comes back over time:** slots 98.05 % plus the pot, roulette 97.30 %, blackjack about 99.5 % with good play, dice 100 %,
  star drop 97.7 % (gentle), 98.5 % (lively) or 97.8 % (wild), lucky wheel 97.96 %, crystal cave 98 %, comet 98 %. Parts of a coin are rounded down.
- **Sound and camera:** the speaker button sets the volume (shared with the rest of Blob) and turns off the wild camera, with its shakes and warps. Reduced motion turns it off too.
- **Getting about:** Space jumps, higher the longer it is held, and once more in the air. Shift dashes, C slides out of a run (or walks), V switches between first and third person.
  Jump against the wall of light at the back to run along it, and climb the discs behind the roulette table up to the crown. On a phone the same moves have buttons.
- **Play fights:** F or a right click strikes, R lets the great move go once the power is full, Q takes the next weapon. No coins are at stake,
  whoever goes down is up again in seconds, and nobody at a game can be touched. "Play fights" off in the menu's settings leaves a member out of it.
- **Music:** an original theme made in the browser, with its own switch in the menu's settings.
- **Who may enter:** everyone whose role has `casino.play`. Take it away from a role in the control room to close the casino to it.

## Checks

```
npm test            # database rules in a local Postgres, no network
npm run typecheck
npm run test:live   # real accounts on a real, fresh project; see the top of the file
```

## Free Plan limits that matter

| Limit | What it means for Blob | What Blob does |
|---|---|---|
| Paused after about a week with little activity | The whole community goes offline until you restore it in the dashboard | Nothing automatic. A few people using it daily is enough. |
| 200 Realtime connections at once | About 200 open tabs. Further ones load and send, but don't update live | One connection per tab, whatever the number of conversations |
| 100 Realtime messages a second | A message in a group of 50 counts about 100 times: one send and one delivery per online member | Group size is capped (50, adjustable to 100). Typing signals go only to people with that conversation open |
| 2 million Realtime messages a month | Around 65,000 a day, counting every delivery and presence change | As above. Watch it under Usage in the dashboard |
| The same, in the casino | Everyone's steps go to everyone there, so the cost grows with the square of the crowd | Steps are sent only when they change, and more rarely the more people there are: about every 0.13 s with two people walking, 1 s with ten |
| 20 presence messages a second | Online dots can lag when many people arrive at once | One shared presence channel; people can opt out |
| 500 MB database | Roughly a million short messages, indexes included | Deleting a message erases its text. The control room shows how much is used |
| 1 GB file storage | A few thousand photos, more if they are small | Photos are shrunk to 1600 px and under 1 MB before upload, 40 a day each; profile and group pictures to 320 px, 20 a day each. Deleting your message deletes its photo |
| 5 GB uncached + 5 GB cached traffic a month | Likely the first limit a busy community meets. Shared by all projects in your organization | 40 messages a page, photos load only when they come into view, signed picture links reused for 12 hours |
| Two active projects | Blob occupies one | |
| No backups | A mistake in the dashboard can't be undone | Export regularly with `npx supabase db dump` |

## Known limits

- **A forgotten password can't be recovered.** There is no email to send a link to. The account needs a new invitation.
- **Messages are not end-to-end encrypted.** Other members, moderators and admins can't read them through Blob, but
  whoever controls the Supabase project can read the database.
- A signed picture link keeps working for up to 12 hours after someone loses access.
- Someone suspended keeps an open Realtime connection until their token renews, within an hour. They can read nothing
  else in the meantime.
- Presence and typing are reported by the browsers themselves. A member with technical skill could fake either.
- A suspended person's screen notices a lifted suspension within a minute, not at once.
- Sounds and notifications work while Blob is open in a tab. Nothing arrives when it is closed: that would need a push service.
- Blocking stops direct messages and being added to groups. In groups both already share, they still see each other.
- Read marks reach your other open devices when they reload or reconnect, not live. "Seen" shows only in conversations of up to 12 people.
- When a moderator removes a message, its photo closes for everyone but the sender and people reviewing a report on it. The file
  itself may stay in storage.
- After a long disconnect, edits to messages further back than the newest 200 loaded ones show up on reload.
- In the casino, positions, feelings, blows and the reels others see are reported by the browsers. A member with technical skill could fake where they stand or a fight,
  but never coins, cards or results. There is no free text in there, only gestures.
- The 18+ question is a question. Nobody's age is verified.
- Two accounts of the same person can trade with each other, so coins say nothing about skill.
- Left out on purpose or for now: poker, roulette bets on splits and corners, blackjack insurance.
- Photos lose their location and other metadata before upload. Other kinds of files can't be sent.
