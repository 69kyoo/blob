"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { api } from "./api";
import { explain } from "./errors";
import { useOneSession } from "./tabs";
import { applyTheme } from "./theme";
import type { Bootstrap } from "./server/bootstrap";
import type { Access, CommunitySettings, Permission, Profile, Settings } from "./types";

type Toast = { id: number; text: string; tone: "plain" | "bad" };
type App = {
  me: Profile; settings: Settings; access: Access; community: CommunitySettings | null;
  can: (p: Permission) => boolean;
  /** Saves and updates everywhere. Throws BlobError. */
  saveProfile: (patch: Partial<Profile>) => Promise<void>;
  /** Applies at once, saves in the background, rolls back with a toast if saving fails. */
  saveSettings: (patch: Partial<Settings>) => void;
  refreshAccess: () => Promise<void>;
  setCommunity: (c: CommunitySettings) => void;
  toast: (text: string, tone?: Toast["tone"]) => void;
  /** Toasts the plain-words explanation of an error. */
  fail: (error: unknown) => void;
  toasts: Toast[];
  /** True when the member or their device asks for less motion. */
  calm: boolean;
};
const Context = createContext<App | null>(null);
export function useApp(): App {
  const app = useContext(Context);
  if (!app) throw new Error("useApp outside AppProvider");
  return app;
}

export function AppProvider({ initial, children }: { initial: Bootstrap; children: ReactNode }) {
  const [me, setMe] = useState(initial.me);
  const [settings, setSettings] = useState(initial.settings);
  const [access, setAccess] = useState(initial.access);
  const [community, setCommunity] = useState(initial.community);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [deviceCalm, setDeviceCalm] = useState(false);
  const next = useRef(0);
  const latest = useRef(settings);
  latest.current = settings;

  const toast = useCallback((text: string, tone: Toast["tone"] = "plain") => {
    const id = ++next.current;
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "bad" ? 6000 : 3500);
  }, []);
  const fail = useCallback((e: unknown) => toast(explain(e), "bad"), [toast]);

  useEffect(() => {
    const q = matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setDeviceCalm(q.matches);
    read();
    q.addEventListener("change", read);
    return () => q.removeEventListener("change", read);
  }, []);
  const calm = deviceCalm || settings.reduce_motion;
  useEffect(() => { document.documentElement.toggleAttribute("data-calm", calm); }, [calm]);
  useEffect(() => applyTheme(settings.theme), [settings.theme]);

  const id = initial.me.id;
  useOneSession(id);
  const saveProfile = useCallback(async (patch: Partial<Profile>) => setMe(await api.saveProfile(id, patch)), [id]);
  const saveSettings = useCallback((patch: Partial<Settings>) => {
    const before = latest.current;
    setSettings((s) => ({ ...s, ...patch }));
    api.saveSettings(id, patch).catch((e) => {
      setSettings((s) => ({ ...s, ...Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof Settings]])) }));
      fail(e);
    });
  }, [id, fail]);
  const refreshAccess = useCallback(async () => setAccess(await api.access()), []);

  const value = useMemo<App>(() => ({
    me, settings, access, community, toasts, calm, toast, fail, saveProfile, saveSettings, refreshAccess, setCommunity,
    can: (p) => access.permissions.includes(p),
  }), [me, settings, access, community, toasts, calm, toast, fail, saveProfile, saveSettings, refreshAccess]);

  return <Context value={value}><MotionConfig reducedMotion={calm ? "always" : "never"}>{children}</MotionConfig></Context>;
}
