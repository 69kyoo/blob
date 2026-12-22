import type { RealtimeChannel, RealtimeChannelOptions } from "@supabase/supabase-js";
import { db } from "./db";

// realtime-js hands back the existing channel for a topic that is still leaving, so a quick return has to wait for it.
const leaving = new Map<string, Promise<unknown>>();

/** Joins a private channel. `listen` adds handlers before the join. Returns a function that leaves. */
export function joinChannel(topic: string, config: Omit<RealtimeChannelOptions["config"], "private">, listen: (channel: RealtimeChannel) => void, status: (s: string, channel: RealtimeChannel) => void) {
  const client = db();
  let gone = false, channel: RealtimeChannel | null = null;
  void (async () => {
    await leaving.get(topic);
    await client.realtime.setAuth();
    if (gone) return;
    const mine = (channel = client.channel(topic, { config: { ...config, private: true } }));
    listen(mine);
    mine.subscribe((s) => { if (!gone) status(s, mine); });
  })().catch(() => { if (!gone && channel === null) setTimeout(() => { if (!gone) again = joinChannel(topic, config, listen, status); }, 5000); });
  let again: (() => void) | null = null;
  return () => {
    gone = true;
    again?.();
    if (!channel) return;
    const done: Promise<unknown> = client.removeChannel(channel).catch(() => {}).then(() => { if (leaving.get(topic) === done) leaving.delete(topic); });
    leaving.set(topic, done);
  };
}
