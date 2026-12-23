"use client";
import { useEffect, type ReactNode } from "react";
import { motion, motionValue, useSpring, useTransform } from "motion/react";

// Where the mouse is, from -1 to 1 on both axes. One listener, however many planes there are.
const across = motionValue(0), down = motionValue(0);
let planes = 0;
const still = () => document.documentElement.hasAttribute("data-calm") || matchMedia("(prefers-reduced-motion: reduce)").matches;
const rest = () => { across.set(0); down.set(0); };
const look = (e: PointerEvent) => {
  if (e.pointerType !== "mouse") return;
  if (still()) return rest();
  across.set((e.clientX / innerWidth) * 2 - 1);
  down.set((e.clientY / innerHeight) * 2 - 1);
};
function watch() {
  if (!planes++) {
    addEventListener("pointermove", look, { passive: true });
    document.documentElement.addEventListener("pointerleave", rest);
  }
  return () => {
    if (--planes) return;
    removeEventListener("pointermove", look);
    document.documentElement.removeEventListener("pointerleave", rest);
    rest();
  };
}
const soft = { stiffness: 70, damping: 18, mass: 0.8 };

/**
 * A sheet standing in the room. `turn` and `tip` are how it stands (degrees), `follow` how far it turns towards the mouse.
 * Text that is read for long belongs on a plane with a small `follow`, or on none. Never put `fixed` elements inside.
 */
export function Plane({ children, className, turn = 0, tip = 0, follow = 3, origin = "50% 50%" }: { children: ReactNode; className?: string; turn?: number; tip?: number; follow?: number; origin?: string }) {
  useEffect(watch, []);
  const x = useSpring(across, soft), y = useSpring(down, soft);
  const rotateY = useTransform(() => turn + x.get() * follow), rotateX = useTransform(() => tip - y.get() * follow * 0.7);
  return <motion.div className={className} style={{ transformPerspective: 1300, rotateX, rotateY, transformOrigin: origin }}>{children}</motion.div>;
}
