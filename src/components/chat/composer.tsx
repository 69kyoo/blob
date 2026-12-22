"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Check, X } from "lucide-react";
import { cx, flow, IconButton } from "@/components/ui";
import { useApp } from "@/lib/app";
import { readDraft, writeDraft } from "@/lib/chat/drafts";
import { useMedia } from "@/lib/chat/media";
import type { Message } from "@/lib/types";

export type Mode = { kind: "reply" | "edit"; message: Message; name: string } | null;
const LIMIT = 4000;

export function Composer({ id, name, silent, mode, onMode, onSend, onEdit, onEditLast, onTyping }: {
  id: string; name: string; silent: string | null; mode: Mode; onMode: (m: Mode) => void;
  onSend: (body: string, replyTo: number | null) => void; onEdit: (m: Message, body: string) => void; onEditLast: () => void; onTyping: () => void;
}) {
  const { me } = useApp();
  const touch = useMedia("(pointer: coarse)");
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(() => readDraft(me.id, id));
  const editing = mode?.kind === "edit" ? mode.message : null;
  const wasEditing = useRef<number | null>(null);

  // an edit borrows the box; the unsent draft waits and comes back
  useEffect(() => {
    if (editing && wasEditing.current !== editing.id) setText(editing.body);
    else if (!editing && wasEditing.current !== null) setText(readDraft(me.id, id));
    wasEditing.current = editing?.id ?? null;
  }, [editing, me.id, id]);
  useEffect(() => {
    if (!mode) return;
    const el = box.current;
    // after the menu or sheet that opened this has given focus back
    const t = setTimeout(() => { el?.focus(); if (mode.kind === "edit") el?.setSelectionRange(el.value.length, el.value.length); }, 30);
    return () => clearTimeout(t);
  }, [mode]);
  useEffect(() => {
    if (matchMedia("(hover: hover) and (pointer: fine)").matches && !document.querySelector("[role=dialog]")) box.current?.focus({ preventScroll: true });
  }, []);

  const fit = useCallback(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "0";
    el.style.height = `${Math.min(el.scrollHeight, 8 * 24 + 24)}px`;
  }, []);
  useLayoutEffect(fit, [text, fit]);
  useEffect(() => { addEventListener("resize", fit); return () => removeEventListener("resize", fit); }, [fit]);

  const length = text.length > LIMIT - 500 ? [...text.trim()].length : text.trim().length;
  const ready = length > 0 && length <= LIMIT && !silent;
  const change = (value: string) => {
    setText(value);
    if (editing) return;
    writeDraft(me.id, id, value);
    if (value.trim()) onTyping();
  };
  const submit = () => {
    if (!ready) return;
    if (editing) {
      if (text.trim() !== editing.body) onEdit(editing, text.trim());
      onMode(null);
    } else {
      onSend(text.trim(), mode?.message.id ?? null);
      writeDraft(me.id, id, "");
      setText("");
      if (mode) onMode(null);
    }
    box.current?.focus();
  };
  const key = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey && !touch) { e.preventDefault(); submit(); }
    else if (e.key === "Escape" && mode) { e.preventDefault(); e.stopPropagation(); onMode(null); }
    else if (e.key === "ArrowUp" && !text && !mode) { e.preventDefault(); onEditLast(); }
  };

  return (
    <div className="mx-auto w-full max-w-[44rem] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <AnimatePresence initial={false}>
        {mode && !silent && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: flow }} className="overflow-hidden">
            <div className="flex items-center gap-2 pb-1 pl-6 pr-1 text-sm">
              <p className="min-w-0 flex-1 truncate text-soft"><span className="font-medium text-accent">{mode.kind === "edit" ? "Editing" : `Replying to ${mode.name}`}</span> {mode.message.body.slice(0, 160).replace(/\s+/g, " ")}</p>
              <IconButton label={mode.kind === "edit" ? "Cancel editing" : "Cancel reply"} onClick={() => onMode(null)}><X /></IconButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {silent ? <p role="status" className="rounded-[1.75rem] bg-veil px-6 py-4 text-center text-soft">{silent}</p> : (
        <form onSubmit={(e) => { e.preventDefault(); submit(); }}
          className="relative flex items-end rounded-[1.75rem] bg-raised shadow-[0_4px_36px_-8px_rgb(var(--glow)/0.4)] transition-shadow duration-500 ease-flow focus-within:shadow-[0_0_0_2px_var(--accent),0_4px_60px_-6px_rgb(var(--glow)/0.7)]">
          <textarea ref={box} rows={1} value={text} onChange={(e) => change(e.target.value)} onKeyDown={key} aria-label={editing ? "Edit message" : `Message ${name}`}
            aria-invalid={length > LIMIT || undefined} placeholder={editing ? "" : `Message ${name}`} enterKeyHint={touch ? "enter" : "send"}
            className="block max-h-[13.5rem] min-h-14 w-full resize-none overflow-y-auto bg-transparent py-4 pl-6 pr-2 leading-6 outline-none placeholder:truncate placeholder:text-faint" />
          {length > LIMIT - 400 && <span role="status" className={cx("shrink-0 self-end pb-4.5 pr-2 text-sm tabular-nums", length > LIMIT ? "text-bad" : "text-faint")}>{LIMIT - length}<span className="sr-only"> characters left</span></span>}
          <button type="submit" disabled={!ready} aria-label={editing ? "Save edit" : "Send"} onPointerDown={(e) => { if (e.pointerType !== "mouse") e.preventDefault(); /* keeps the keyboard up */ }}
            className={cx("m-1.5 grid size-11 shrink-0 place-items-center rounded-full transition-[scale,opacity,box-shadow,background-color] duration-300 ease-flow active:scale-90", ready ? "lit glow" : "scale-90 bg-press text-faint")}>
            {editing ? <Check aria-hidden className="size-5" /> : <ArrowUp aria-hidden className="size-5" />}
          </button>
        </form>
      )}
    </div>
  );
}
