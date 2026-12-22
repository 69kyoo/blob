"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useApp } from "@/lib/app";
import { full } from "@/lib/time";
import { Button, Dialog } from "./ui";

const KEY = "blob:warnings-read";

/** Shows a moderator's warning once per device. */
export function Warnings() {
  const { access } = useApp();
  const [read, setRead] = useState<string[] | null>(null);
  useEffect(() => { try { setRead(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch { setRead([]); } }, []);
  const next = read && access.warnings.find((w) => !read.includes(w.id));
  const done = () => {
    if (!next) return;
    const all = [...(read ?? []), next.id].slice(-50);
    localStorage.setItem(KEY, JSON.stringify(all));
    setRead(all);
  };
  return (
    <Dialog open={!!next} onClose={done} title="A warning from the moderators">
      <AnimatePresence mode="wait">
        {next && (
          <motion.div key={next.id} exit={{ opacity: 0 }}>
            <p className="text-lg [overflow-wrap:anywhere]">{next.reason}</p>
            <p className="mt-2 text-sm text-faint">{full(next.created_at)}</p>
            <Button className="mt-6 w-full" data-autofocus onClick={done}>I understand</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </Dialog>
  );
}
