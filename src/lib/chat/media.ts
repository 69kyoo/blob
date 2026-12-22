"use client";
import { useCallback, useEffect, useSyncExternalStore } from "react";

export function useMedia(query: string): boolean {
  const subscribe = useCallback((l: () => void) => {
    const q = matchMedia(query);
    q.addEventListener("change", l);
    return () => q.removeEventListener("change", l);
  }, [query]);
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => false);
}
const onResize = (l: () => void) => { addEventListener("resize", l); return () => removeEventListener("resize", l); };
export const useWidth = () => useSyncExternalStore(onResize, () => innerWidth, () => 1280);

/** iOS lays its keyboard over the page instead of shrinking it. Publishes the covered height as --keyboard. */
export function useKeyboardInset() {
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const measure = () => {
      if (v.scale > 1.01) return; // pinch zoom, not a keyboard
      const covered = Math.round(window.innerHeight - v.height);
      document.documentElement.style.setProperty("--keyboard", `${covered > 80 ? covered : 0}px`);
      if (covered > 80 && window.scrollY) window.scrollTo(0, 0);
    };
    v.addEventListener("resize", measure);
    v.addEventListener("scroll", measure);
    return () => {
      v.removeEventListener("resize", measure);
      v.removeEventListener("scroll", measure);
      document.documentElement.style.removeProperty("--keyboard");
    };
  }, []);
}
