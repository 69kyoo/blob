"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ExternalLink, ImageOff, X } from "lucide-react";
import { cx, flow } from "@/components/ui";
import { imageUrl, knownUrl } from "@/lib/images";
import { usePerson } from "@/lib/people";
import { full } from "@/lib/time";
import type { Message } from "@/lib/types";

/** The link of a message's photo: null while it is fetched, false when it can't be had. */
export function usePhoto(path: string | null, local?: string): string | null | false {
  const [got, setGot] = useState<{ path: string; url: string | false } | null>(null);
  const ready = local ?? (path ? knownUrl("message-images", path) : null);
  useEffect(() => {
    if (ready || !path) return;
    let live = true;
    void imageUrl("message-images", path).then((url) => { if (live) setGot({ path, url: url ?? false }); });
    return () => { live = false; };
  }, [path, ready]);
  return ready ?? (got && got.path === path ? got.url : null);
}

/** A photo in its own shape, so nothing jumps when it arrives. */
export function Photo({ m, local, onOpen, square, className }: { m: Message; local?: string; onOpen?: () => void; square?: boolean; className?: string }) {
  const url = usePhoto(m.image_path, local);
  const [broken, setBroken] = useState(false);
  const w = m.image_width ?? 4, h = m.image_height ?? 3;
  // very long pictures are cut in the thread and whole when opened
  const ratio = square ? 1 : Math.min(2.6, Math.max(0.55, w / h));
  const width = square ? undefined : Math.max(96, Math.min(320, w, 380 * ratio));
  const lost = url === false || broken;
  return (
    <button type="button" onClick={onOpen} disabled={!url || lost || !onOpen} aria-label="Open photo" className={cx("relative block max-w-full overflow-hidden bg-press", className)} style={{ aspectRatio: ratio, width }}>
      {lost ? <span className="absolute inset-0 grid place-content-center justify-items-center gap-1 p-2 text-center text-xs text-soft"><ImageOff aria-hidden className="size-5" />{!square && "This photo isn't available"}</span>
        : url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" draggable={false} loading="lazy" onError={() => setBroken(true)} className="absolute inset-0 size-full object-cover transition-[scale] duration-700 ease-flow hover:scale-[1.03]" />
        ) : <span aria-hidden className="bg-press absolute inset-0 animate-pulse" />}
    </button>
  );
}

/** One photo over everything. Closes on Escape, the button, or a click beside it. */
export function Lightbox({ m, onClose }: { m: Message | null; onClose: () => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return createPortal(<AnimatePresence>{m?.image_path && <View key={m.id} m={m} onClose={onClose} />}</AnimatePresence>, document.body);
}
function View({ m, onClose }: { m: Message; onClose: () => void }) {
  const url = usePhoto(m.image_path);
  const p = usePerson(m.sender_id);
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef(typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null));
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const back = opener.current, el = box.current!;
    el.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); }
      if (e.key !== "Tab") return;
      const all = [...el.querySelectorAll<HTMLElement>("a[href], button")], i = all.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      all.at((i + (e.shiftKey ? -1 : 1)) % all.length)?.focus();
    };
    el.addEventListener("keydown", key);
    return () => { el.removeEventListener("keydown", key); back?.focus?.({ preventScroll: true }); };
  }, []);
  const round = "lifted grid size-11 place-items-center rounded-full bg-raised text-ink transition-[scale] hover:scale-105 active:scale-95";
  return (
    <motion.div ref={box} role="dialog" aria-modal="true" aria-label={`Photo from ${p?.display_name ?? "a member"}`} tabIndex={-1}
      className="fixed inset-0 z-[55] flex flex-col bg-[rgb(var(--shade)/0.86)] outline-none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
      <header className="flex items-center gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))] text-white">
        <p className="grid min-w-0 flex-1 grid-cols-1 pl-2"><span className="truncate font-medium">{p?.display_name ?? "Former member"}</span><time dateTime={m.created_at} className="text-sm opacity-80">{full(m.created_at)}</time></p>
        {url && <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Open in a new tab" title="Open in a new tab" className={round}><ExternalLink aria-hidden className="size-5" /></a>}
        <button type="button" aria-label="Close photo" title="Close" onClick={onClose} className={round}><X aria-hidden className="size-5" /></button>
      </header>
      <div className="grid min-h-0 flex-1 place-items-center p-4 pt-0" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        {url && (
          // eslint-disable-next-line @next/next/no-img-element
          <motion.img src={url} alt="" draggable={false} initial={{ scale: 0.82, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} transition={{ duration: 0.45, ease: flow }}
            className="max-h-full min-h-0 max-w-full rounded-xl object-contain" style={{ gridArea: "1/1" }} />
        )}
        {url === false && <p className="text-white">This photo isn't available anymore.</p>}
      </div>
    </motion.div>
  );
}
