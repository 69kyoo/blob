"use client";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useApp } from "@/lib/app";
import type { AuraForm, AuraKey } from "@/lib/auras";
import { BlobCanvas, type BlobHandle } from "./canvas";

export type Station = {
  /** Centre, as a fraction of the viewport. May lie outside 0..1 to peek in from an edge. */
  x: number; y: number;
  /** Diameter as a fraction of the shorter viewport side. Stretching keeps the area. */
  size: number;
  /** Width divided by height. Above 1 it lies down, like the reference that holds a word. */
  stretch?: number;
  /** 0 is gone, 1 is full light. Behind text use at most 0.35. */
  intensity?: number;
  aura?: AuraKey; form?: AuraForm;
};
export type BlobApi = {
  /** Glide to a new place. */
  go: (s: Station) => void;
  /** A quick swell, 0..1. For sending, success, arrival. */
  pulse: (strength?: number) => void;
  /** Keep a gentle ripple going, for example while someone types. */
  ripple: (on: boolean) => void;
};
const Context = createContext<BlobApi>({ go() {}, pulse() {}, ripple() {} });
export const useBlob = () => useContext(Context);

/** Sends the Blob to a station while the calling component is mounted or its values change. */
export function useStation(s: Station) {
  const blob = useBlob();
  const key = JSON.stringify(s);
  useEffect(() => blob.go(JSON.parse(key) as Station), [blob, key]);
}

/** Set by the sign-in screen: the next time the Blob is mounted, it arrives. */
const ENTRANCE = "blob:entrance";
function takeEntrance() {
  try {
    const due = sessionStorage.getItem(ENTRANCE) === "1";
    sessionStorage.removeItem(ENTRANCE);
    return due;
  } catch { return false; }
}

export function BlobStage({ children }: { children: ReactNode }) {
  const { me, calm } = useApp();
  const blob = useRef<BlobHandle>(null);
  const content = useRef<HTMLDivElement>(null);
  const due = useRef<boolean | null>(null);
  const api = useMemo<BlobApi>(() => ({
    go: (s) => blob.current?.go(s), pulse: (n) => blob.current?.pulse(n), ripple: (on) => blob.current?.ripple(on),
  }), []);

  useLayoutEffect(() => {
    due.current ??= takeEntrance();
    if (!due.current) return;
    const el = content.current!;
    if (calm || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      due.current = false;
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      return;
    }
    el.style.opacity = "0";
    el.style.pointerEvents = "none";
    const reveal = () => {
      if (!due.current) return;
      due.current = false;
      el.style.opacity = el.style.pointerEvents = "";
      el.animate(
        [{ opacity: 0, filter: "blur(22px)", transform: "scale(1.035)" }, { opacity: 1, filter: "blur(0px)", transform: "scale(1)" }],
        { duration: 1100, delay: 140, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" },
      );
    };
    const skip = () => { blob.current?.skip(); reveal(); };
    if (!blob.current?.enter(reveal)) reveal();
    // Whatever happens to the drawing, the page opens.
    const late = setTimeout(skip, 2600);
    addEventListener("pointerdown", skip, { once: true });
    addEventListener("keydown", skip, { once: true });
    return () => {
      clearTimeout(late);
      removeEventListener("pointerdown", skip);
      removeEventListener("keydown", skip);
      el.style.opacity = el.style.pointerEvents = "";
    };
    // Only the first mount can be an arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Context value={api}>
      <BlobCanvas ref={blob} look={{ aura: me.aura, form: me.aura_form }} calm={calm} />
      <div ref={content}>{children}</div>
    </Context>
  );
}
