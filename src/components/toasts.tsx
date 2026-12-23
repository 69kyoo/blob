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
          <motion.p key={t.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: flow }} className={cx("lifted max-w-md rounded-lg bg-raised px-4 py-2.5 text-center text-sm font-medium", t.tone === "bad" && "text-bad")}>{t.text}</motion.p>
        ))}
      </AnimatePresence>
    </div>
  );
}
