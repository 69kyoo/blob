"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useApp } from "./app";
import { joinChannel } from "./channel";
import type { Trade } from "./casino/types";
import type { Message } from "./types";

// Two channels per member, whatever the number of conversations:
//   user:<id>            messages and changes addressed to me, written only by the database
//   presence:community   who is here
type Events = {
  message: { op: "insert" | "update"; message: Message };
  conversation: { id: string; removed?: boolean };
  /** Someone who shares it has read up to here. */
  read: { id: string; user: string; upTo: number };
  access: Record<string, never>;
  /** A trade of mine was offered, taken or closed. */
  casino: { trade: Trade };
  /** The connection opened or came back: whatever happened in between has to be fetched. */
  resync: undefined;
};
type Handler<K extends keyof Events> = (payload: Events[K]) => void;
type Live = { online: ReadonlySet<string>; connected: boolean; on: <K extends keyof Events>(event: K, fn: Handler<K>) => () => void };

const Context = createContext<Live | null>(null);
export function useLive(): Live {
  const live = useContext(Context);
  if (!live) throw new Error("useLive outside RealtimeProvider");
  return live;
}
/** Calls the latest `fn` for each event without resubscribing. */
export function useLiveEvent<K extends keyof Events>(event: K, fn: Handler<K>) {
  const { on } = useLive();
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => on(event, (p) => latest.current(p)), [event, on]);
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { me, settings, refreshAccess } = useApp();
  const [online, setOnline] = useState<ReadonlySet<string>>(new Set());
  const [connected, setConnected] = useState(true);
  const handlers = useRef(new Map<keyof Events, Set<Handler<never>>>());

  const on = useCallback<Live["on"]>((event, fn) => {
    const set = handlers.current.get(event) ?? new Set();
    handlers.current.set(event, set);
    set.add(fn as Handler<never>);
    return () => void set.delete(fn as Handler<never>);
  }, []);
  const emit = useCallback(<K extends keyof Events>(event: K, payload: Events[K]) => {
    handlers.current.get(event)?.forEach((fn) => (fn as Handler<K>)(payload));
  }, []);

  useEffect(() => {
    let joined = false, gone = false, grace: ReturnType<typeof setTimeout> | undefined;
    const leave = joinChannel(`user:${me.id}`, {}, (channel) => {
      channel
        .on("broadcast", { event: "message" }, ({ payload }) => emit("message", payload as Events["message"]))
        .on("broadcast", { event: "conversation" }, ({ payload }) => emit("conversation", payload as Events["conversation"]))
        .on("broadcast", { event: "read" }, ({ payload }) => emit("read", payload as Events["read"]))
        .on("broadcast", { event: "casino" }, ({ payload }) => emit("casino", payload as Events["casino"]))
        .on("broadcast", { event: "access" }, () => { void refreshAccess().catch(() => {}); emit("access", {}); });
    }, (status) => {
      clearTimeout(grace);
      if (status === "SUBSCRIBED") {
        setConnected(true);
        joined = true;
        emit("resync", undefined); // also the first time: something may have arrived between loading and joining
      } else grace = setTimeout(() => { if (!gone) setConnected(false); }, 4000); // short blips stay quiet
    });
    const wake = () => { if (document.visibilityState === "visible" && joined) emit("resync", undefined); };
    let hiddenAt = 0;
    const visibility = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (Date.now() - hiddenAt > 60_000) wake();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("online", wake);
    return () => {
      gone = true;
      clearTimeout(grace);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("online", wake);
      leave();
    };
  }, [me.id, emit, refreshAccess]);

  const share = settings.share_presence;
  useEffect(() => joinChannel("presence:community", { presence: { key: me.id } }, (channel) => {
    channel.on("presence", { event: "sync" }, () => {
      const now = Object.keys(channel.presenceState());
      setOnline((was) => (was.size === now.length && now.every((id) => was.has(id)) ? was : new Set(now)));
    });
  }, (status, channel) => { if (status === "SUBSCRIBED" && share) void channel.track({}); }), [me.id, share]);

  const value = useMemo(() => ({ online, connected, on }), [online, connected, on]);
  return <Context value={value}>{children}</Context>;
}
