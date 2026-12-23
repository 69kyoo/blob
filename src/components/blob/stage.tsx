"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useApp } from "@/lib/app";
import { Vessel, type VesselHandle } from "./vessel";
export { Cell, useBlob, useWear } from "./vessel";

/** Set by the sign-in screen: the body has just swallowed the page, and draws back to show what is inside. */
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
  const blob = useRef<VesselHandle>(null);
  const content = useRef<HTMLDivElement>(null);
  const due = useRef<boolean | null>(null);

  useLayoutEffect(() => {
    due.current ??= takeEntrance();
    if (!due.current) return;
    const el = content.current!, less = calm || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const show = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: less ? 300 : 900, delay: less ? 0 : 750, easing: "ease-out", fill: "backwards" });
    if (less) return;
    blob.current?.flood(true, true);
    const open = setTimeout(() => { blob.current?.flood(false); blob.current?.pulse(1); due.current = false; }, 260);
    // Nobody has to wait for it.
    const skip = () => { show.finish(); blob.current?.flood(false, true); };
    addEventListener("pointerdown", skip, { once: true });
    addEventListener("keydown", skip, { once: true });
    return () => { clearTimeout(open); show.finish(); removeEventListener("pointerdown", skip); removeEventListener("keydown", skip); };
    // Only the first mount can be an arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Vessel ref={blob} look={{ aura: me.aura, form: me.aura_form }} calm={calm}>
      <div ref={content} data-page="">{children}</div>
    </Vessel>
  );
}
