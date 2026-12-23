"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Megaphone, X } from "lucide-react";
import { flow, IconButton } from "@/components/ui";
import { useApp } from "@/lib/app";
import { full } from "@/lib/time";

const KEY = "blob:announcement-read";

/** What the owner tells everyone, until it is closed on this device or replaced by a newer one. */
export function Announcement() {
  const { access } = useApp();
  const [read, setRead] = useState<string | null | undefined>(undefined);
  useEffect(() => { try { setRead(localStorage.getItem(KEY)); } catch { setRead(null); } }, []);
  const a = access.announcement, on = !!a && read !== undefined && read !== a.at;
  return (
    <AnimatePresence initial={false}>
      {on && (
        <motion.aside key={a.at} aria-label="Announcement" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease: flow }} className="shrink-0 overflow-hidden px-5">
          <div className="solid mb-2 flex items-start gap-3 rounded-[1.6rem] bg-veil py-2 pl-5 pr-1.5">
            <Megaphone aria-hidden className="mt-2.5 size-4.5 shrink-0 text-accent" />
            <p title={full(a.at)} className="max-h-32 min-w-0 flex-1 overflow-y-auto whitespace-pre-wrap py-1.5 text-sm [overflow-wrap:anywhere]">{a.text}</p>
            <IconButton label="Close announcement" className="size-9!" onClick={() => { try { localStorage.setItem(KEY, a.at); } catch { /* closed until the tab reloads */ } setRead(a.at); }}><X /></IconButton>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
