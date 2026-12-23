"use client";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Check, ImagePlus, Smile, X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { cx, Dots, flow, IconButton } from "@/components/ui";
import { useApp } from "@/lib/app";
import { readDraft, writeDraft } from "@/lib/chat/drafts";
import { oneLine } from "@/lib/chat/format";
import { useMedia } from "@/lib/chat/media";
import { photo as prepare, type Photo } from "@/lib/images";
import type { Message, Profile } from "@/lib/types";
import { EmojiPicker } from "./emoji-picker";

export type Mode = { kind: "reply" | "edit"; message: Message; name: string } | null;
export type ComposerHandle = { add: (file: File) => void };
const LIMIT = 4000;

export function Composer({ id, name, silent, silentAction, mode, members, onMode, onSend, onEdit, onEditLast, onTyping, ref }: {
  id: string; name: string; silent: string | null; silentAction?: ReactNode; mode: Mode; /** Who can be mentioned; empty between two people. */ members: Profile[];
  onMode: (m: Mode) => void; onSend: (body: string, replyTo: number | null, photo: Photo | null) => void; onEdit: (m: Message, body: string) => void; onEditLast: () => void; onTyping: () => void; ref?: Ref<ComposerHandle>;
}) {
  const { me, fail } = useApp();
  const touch = useMedia("(pointer: coarse)");
  const box = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), root = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(() => readDraft(me.id, id));
  const [photo, setPhoto] = useState<Photo | "busy" | null>(null);
  const [picking, setPicking] = useState(false);
  const [caret, setCaret] = useState(0);
  const [choice, setChoice] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null); // where a list of names was closed with Escape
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

  // ───────────── a photo waiting to be sent
  const waiting = useRef<Photo | null>(null);
  waiting.current = photo === "busy" ? null : photo;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; if (waiting.current) URL.revokeObjectURL(waiting.current.url); }; }, []);
  const add = async (f: File) => {
    if (silent || editing || photo === "busy") return;
    const had = photo;
    setPhoto("busy");
    try {
      const next = await prepare(f);
      if (!alive.current) return URL.revokeObjectURL(next.url);
      if (had) URL.revokeObjectURL(had.url);
      setPhoto(next);
      if (!touch) box.current?.focus();
    } catch (e) { if (alive.current) { setPhoto(had); fail(e); } }
  };
  useImperativeHandle(ref, () => ({ add: (f) => void add(f) }));
  const drop = () => { if (photo && photo !== "busy") URL.revokeObjectURL(photo.url); setPhoto(null); box.current?.focus(); };
  const paste = (e: ClipboardEvent) => {
    const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
    if (f && !e.clipboardData.getData("text/plain")) { e.preventDefault(); void add(f); }
  };

  // ───────────── names after an @
  const asked = useMemo(() => {
    const m = members.length ? /(?:^|[\s(])@([a-z0-9_]*)$/i.exec(text.slice(0, caret)) : null;
    return m ? { at: caret - m[1]!.length - 1, term: m[1]!.toLowerCase() } : null;
  }, [members.length, text, caret]);
  const names = useMemo(() => {
    if (!asked || dismissed === asked.at) return [];
    const fits = (p: Profile) => p.username.startsWith(asked.term) || p.display_name.toLowerCase().split(/\s+/).some((w) => w.startsWith(asked.term));
    return members.filter((p) => p.id !== me.id && fits(p)).slice(0, 6);
  }, [asked, dismissed, members, me.id]);
  const chosen = Math.min(choice, names.length - 1);
  /** Types into the box as a person would, so undo keeps working. */
  const insert = (value: string, from?: number, to?: number) => {
    const el = box.current;
    if (!el) return;
    el.focus();
    if (from !== undefined) el.setSelectionRange(from, to ?? from);
    if (!document.execCommand("insertText", false, value)) {
      el.setRangeText(value, el.selectionStart, el.selectionEnd, "end");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    setCaret(el.selectionStart);
  };
  const mention = (p: Profile) => { if (asked) insert(`@${p.username} `, asked.at, caret); setChoice(0); };
  const wrap = (mark: string) => {
    const el = box.current!, a = el.selectionStart, b = el.selectionEnd;
    insert(mark + el.value.slice(a, b) + mark, a, b);
    el.setSelectionRange(a + mark.length, b + mark.length);
  };

  const length = text.length > LIMIT - 500 ? [...text.trim()].length : text.trim().length;
  const ready = (length > 0 || (!editing && !!photo) || !!editing?.image_path) && photo !== "busy" && length <= LIMIT && !silent;
  const change = (value: string) => {
    setText(value);
    setChoice(0);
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
      onSend(text.trim(), mode?.message.id ?? null, photo);
      writeDraft(me.id, id, "");
      setText("");
      setPhoto(null);
      setPicking(false);
      if (mode) onMode(null);
    }
    box.current?.focus();
  };
  const key = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (names.length) {
      const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (by) { e.preventDefault(); return setChoice((chosen + by + names.length) % names.length); }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); return mention(names[chosen]!); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return setDismissed(asked!.at); }
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "b" || e.key === "i")) { e.preventDefault(); return wrap(e.key === "b" ? "*" : "_"); }
    if (e.key === "Enter" && !e.shiftKey && !touch) { e.preventDefault(); submit(); }
    else if (e.key === "Escape" && picking) { e.preventDefault(); e.stopPropagation(); setPicking(false); }
    else if (e.key === "Escape" && mode) { e.preventDefault(); e.stopPropagation(); onMode(null); }
    else if (e.key === "ArrowUp" && !text && !mode && !photo) { e.preventDefault(); onEditLast(); }
  };
  useEffect(() => {
    if (!picking) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as globalThis.Node)) setPicking(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [picking]);

  return (
    <div className="mx-auto w-full max-w-[44rem] px-5 pb-[max(1.1rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-[max(1.7rem,env(safe-area-inset-bottom))]">
      <AnimatePresence initial={false}>
        {mode && !silent && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: flow }} className="overflow-hidden">
            <div className="flex items-center gap-2 pb-1 pl-6 pr-1 text-sm">
              <p className="min-w-0 flex-1 truncate text-soft"><span className="font-medium text-accent">{mode.kind === "edit" ? "Editing" : `Replying to ${mode.name}`}</span> {oneLine(mode.message)}</p>
              <IconButton label={mode.kind === "edit" ? "Cancel editing" : "Cancel reply"} onClick={() => onMode(null)}><X /></IconButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {silent ? <div role="status" className="grid justify-items-center gap-1 rounded-[1.75rem] bg-veil px-6 py-4 text-center text-soft"><p>{silent}</p>{silentAction}</div> : (
        <div ref={root} className="relative">
          <AnimatePresence>
            {names.length > 0 && (
              <motion.ul key="names" id="mention-names" role="listbox" aria-label="People to mention" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.18 }} className="lifted absolute bottom-full left-0 z-30 mb-2 w-72 max-w-full rounded-3xl bg-raised p-1.5">
                {names.map((p, i) => (
                  <li key={p.id} id={`mention-${p.id}`} role="option" aria-selected={i === chosen} onPointerDown={(e) => e.preventDefault()} onPointerMove={() => setChoice(i)} onClick={() => mention(p)}
                    className={cx("flex min-h-12 cursor-pointer items-center gap-3 rounded-[1.2rem] px-3", i === chosen && "bg-press")}>
                    <Avatar of={p} size={30} /><span className="min-w-0 flex-1 truncate">{p.display_name} <span className="text-sm text-faint">@{p.username}</span></span>
                  </li>
                ))}
              </motion.ul>
            )}
            {picking && (
              <motion.div key="emoji" role="dialog" aria-label="Emoji" initial={{ opacity: 0, y: 14, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.96 }} transition={{ duration: 0.24, ease: flow }} style={{ transformOrigin: "10% 100%" }}
                onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setPicking(false); box.current?.focus(); } }} className="lifted absolute bottom-full left-0 z-30 mb-3 w-[22rem] max-w-full rounded-[2rem] bg-raised p-3">
                <EmojiPicker className="h-[min(21rem,42dvh)]" onPick={(e) => { insert(e); if (!touch) setPicking(false); }} />
              </motion.div>
            )}
          </AnimatePresence>
          <form onSubmit={(e) => { e.preventDefault(); submit(); }}
            className="relative lifted rounded-[1.75rem] bg-raised transition-shadow duration-500 ease-flow focus-within:shadow-[0_0_0_2px_var(--accent),0_6px_0_1px_var(--edge),0_24px_60px_-10px_rgb(var(--glow)/0.7)]">
            {photo && !editing && (
              <div className="flex items-end gap-1 px-4 pt-4">
                {photo === "busy" ? <span className="well grid size-24 place-items-center rounded-3xl bg-veil text-accent"><Dots label="Preparing the photo" /></span>
                  /* eslint-disable-next-line @next/next/no-img-element */
                  : <><img src={photo.url} alt="The photo you're about to send" className="solid max-h-36 max-w-[70%] rounded-3xl object-contain" /><IconButton label="Remove photo" className="self-start" onClick={drop}><X /></IconButton></>}
              </div>
            )}
            <div className="flex items-end">
              <div className="flex shrink-0 py-1.5 pl-1.5">
                <IconButton label="Emoji" active={picking} aria-expanded={picking} onClick={() => setPicking((p) => !p)}><Smile /></IconButton>
                {!editing && <IconButton label="Add a photo" className="-ml-1.5" disabled={photo === "busy"} onClick={() => file.current?.click()}><ImagePlus /></IconButton>}
                <input ref={file} type="file" accept="image/*" hidden aria-hidden tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f); }} />
              </div>
              <textarea ref={box} rows={1} value={text} onChange={(e) => { change(e.target.value); setCaret(e.target.selectionStart); }} onSelect={(e) => setCaret(e.currentTarget.selectionStart)} onKeyDown={key} onPaste={paste} onFocus={() => touch && setPicking(false)} aria-label={editing ? "Edit message" : `Message ${name}`}
                aria-invalid={length > LIMIT || undefined} aria-autocomplete={members.length ? "list" : undefined} aria-controls={names.length ? "mention-names" : undefined} aria-activedescendant={names.length ? `mention-${names[chosen]!.id}` : undefined}
                placeholder={editing ? "" : photo ? "Say something about it" : `Message ${name}`} enterKeyHint={touch ? "enter" : "send"}
                className="block max-h-[13.5rem] min-h-14 w-full resize-none overflow-y-auto bg-transparent py-4 pl-2 pr-2 leading-6 outline-none placeholder:truncate placeholder:text-faint" />
              {length > LIMIT - 400 && <span role="status" className={cx("shrink-0 self-end pb-4.5 pr-2 text-sm tabular-nums", length > LIMIT ? "text-bad" : "text-faint")}>{LIMIT - length}<span className="sr-only"> characters left</span></span>}
              <button type="submit" disabled={!ready} aria-label={editing ? "Save edit" : "Send"} onPointerDown={(e) => { if (e.pointerType !== "mouse") e.preventDefault(); /* keeps the keyboard up */ }}
                className={cx("m-1.5 grid size-11 shrink-0 place-items-center rounded-full transition-[scale,opacity,box-shadow,background-color] duration-300 ease-flow active:scale-90", ready ? "lit glow" : "scale-90 bg-press text-faint")}>
                {editing ? <Check aria-hidden className="size-5" /> : <ArrowUp aria-hidden className="size-5" />}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
