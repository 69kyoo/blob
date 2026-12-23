"use client";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useApp } from "@/lib/app";
import { cx, flow } from "./ui";

export function Toasts() {
  const { toasts } = useApp(), low = usePathname() === "/casino"; // below the purse there
  return (
    <div aria-live="polite" className={cx("pointer-events-none visible fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4", low ? "top-28" : "top-[max(1rem,env(safe-area-inset-top))]")}>
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.p key={t.id} layout initial={{ opacity: 0, y: -24, scale: 0.8, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.85, filter: "blur(8px)" }} transition={{ duration: 0.5, ease: flow }}
            style={{ transformPerspective: 700 }} className={cx("lifted max-w-md rounded-full bg-raised px-6 py-3 text-center text-sm font-medium", t.tone === "bad" && "text-bad")}>{t.text}</motion.p>
        ))}
      </AnimatePresence>
    </div>
  );
}
