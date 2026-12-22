"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useApp } from "../app";
import { joinChannel } from "../channel";
import { useLiveEvent } from "../realtime";

/** Who else is typing in the open conversation, and a function to say that I am. */
export function useTyping(id: string, members: string[], on: boolean) {
  const { me } = useApp();
  const [typers, setTypers] = useState<string[]>([]);
  const live = useRef<RealtimeChannel | null>(null);
  const drop = useRef<(user: string) => void>(() => {});
  const allowed = useRef(members);
  allowed.current = members;
  const said = useRef(0);

  useEffect(() => {
    if (!on) return;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const forget = (user: string) => {
      clearTimeout(timers.get(user));
      if (timers.delete(user)) setTypers((t) => t.filter((x) => x !== user));
    };
    drop.current = forget;
    const leave = joinChannel(`conv:${id}`, {}, (channel) => {
      channel.on("broadcast", { event: "typing" }, ({ payload }) => {
        const user: unknown = payload?.user_id;
        if (typeof user !== "string" || user === me.id || !allowed.current.includes(user)) return;
        clearTimeout(timers.get(user));
        timers.set(user, setTimeout(() => forget(user), 4000));
        setTypers((t) => (t.includes(user) ? t : [...t, user]));
      });
    }, (status, channel) => { live.current = status === "SUBSCRIBED" ? channel : null; });
    return () => {
      leave();
      live.current = null;
      drop.current = () => {};
      said.current = 0;
      timers.forEach(clearTimeout);
      setTypers([]);
    };
  }, [id, me.id, on]);

  // whoever just sent something has stopped typing
  useLiveEvent("message", ({ op, message }) => { if (op === "insert" && message.conversation_id === id && message.sender_id) drop.current(message.sender_id); });

  const signal = useCallback(() => {
    if (!live.current || Date.now() - said.current < 2500) return;
    said.current = Date.now();
    void live.current.send({ type: "broadcast", event: "typing", payload: { user_id: me.id } }).catch(() => {});
  }, [me.id]);
  return { typers, signal };
}
