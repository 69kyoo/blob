"use client";
import { useEffect } from "react";

const NAME = "blob:session";

/** Tells other tabs that this browser is signed out. */
export function signedOut() {
  const c = new BroadcastChannel(NAME);
  c.postMessage(null);
  c.close();
}

/** Tabs share one session, so a tab showing someone who signed out, or was replaced, starts over. */
export function useOneSession(me: string) {
  useEffect(() => {
    const c = new BroadcastChannel(NAME);
    c.onmessage = ({ data }) => { if (data !== me) location.assign("/enter"); }; // which leads home when someone is signed in
    c.postMessage(me);
    return () => c.close();
  }, [me]);
}
