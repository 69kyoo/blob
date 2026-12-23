"use client";
import {
  createContext, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, X } from "lucide-react";

export const cx = (...c: unknown[]) => c.filter((x) => typeof x === "string" && x).join(" ");
export const flow = [0.22, 1, 0.36, 1] as const;
export const springy = { type: "spring", stiffness: 520, damping: 44 } as const;

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: "lit" | "quiet" | "bare" | "bad"; busy?: boolean; size?: "md" | "sm" };
export function Button({ look = "lit", busy, size = "md", className, children, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined}
      className={cx(
        "relative inline-flex w-full select-none items-center justify-center gap-2 rounded-lg font-medium transition-[background-color,color,box-shadow,opacity,translate,filter] duration-200 ease-flow disabled:opacity-45",
        size === "md" ? "min-h-11 px-5" : "min-h-9 px-3.5 text-sm pointer-coarse:min-h-11",
        look === "lit" && "lit key-lit",
        look === "quiet" && "key text-ink",
        look === "bare" && "text-soft hover:bg-press hover:text-ink",
        look === "bad" && "key-bad", className)}
      {...rest}>
      <span className={cx("inline-flex items-center gap-2", busy && "opacity-0")}>{children}</span>
      {busy && <span className="absolute inset-0 grid place-items-center"><Dots /></span>}
    </button>
  );
}

export function IconButton({ label, className, children, active, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={cx("grid size-11 shrink-0 place-items-center rounded-lg transition-[background-color,color] duration-200 hover:bg-press hover:text-ink disabled:opacity-40 [&_svg]:size-5",
        active ? "bg-press text-accent" : "text-soft", className)} {...rest}>
      {children}
    </button>
  );
}

/** Three breathing dots. Says "working" to screen readers unless `label` is empty. */
export function Dots({ label = "Working" }: { label?: string }) {
  return (
    <span role={label ? "status" : undefined} aria-label={label || undefined} className="inline-flex items-center gap-1">
      {[0, 1, 2].map((i) => (
        <motion.i key={i} className="size-1.5 rounded-full bg-current" animate={{ opacity: [0.25, 1, 0.25] }}
          transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.16, ease: "easeInOut" }} />
      ))}
    </span>
  );
}

const fieldLook = "well w-full rounded-lg bg-raised px-3.5 text-ink placeholder:text-faint outline-none transition-shadow duration-200 focus:shadow-[inset_0_0_0_1px_var(--accent),0_0_0_3px_var(--halo)] aria-invalid:shadow-[0_0_0_2px_var(--bad)]";
type Shared = { label: string; hint?: ReactNode; error?: string | null; end?: ReactNode; hideLabel?: boolean };
function Frame({ id, label, hint, error, hideLabel, children }: Shared & { id: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-sm font-medium text-soft"}>{label}</label>
      {children}
      {(error || hint) && <p id={id + "-note"} role={error ? "alert" : undefined} className={cx("text-sm", error ? "text-bad" : "text-faint")}>{error || hint}</p>}
    </div>
  );
}
export function Field({ label, hint, error, end, hideLabel, className, ...rest }: Shared & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Frame {...{ id, label, hint, error, hideLabel }}>
      <div className="relative">
        <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? id + "-note" : undefined}
          className={cx(fieldLook, "h-11", end && "pr-12", className)} {...rest} />
        {end && <div className="absolute inset-y-0 right-0 flex items-center">{end}</div>}
      </div>
    </Frame>
  );
}
export function TextArea({ label, hint, error, hideLabel, className, ...rest }: Shared & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <Frame {...{ id, label, hint, error, hideLabel }}>
      <textarea id={id} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? id + "-note" : undefined}
        className={cx(fieldLook, "resize-none py-2.5", className)} {...rest} />
    </Frame>
  );
}

export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex min-h-12 items-center justify-between gap-6">
      <label htmlFor={id} className={cx("grid flex-1", disabled && "opacity-60")}><span>{label}</span>{hint && <span className="text-sm text-faint">{hint}</span>}</label>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cx("flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 disabled:opacity-45", checked ? "justify-end bg-fill" : "justify-start bg-[var(--off)]")}>
        <motion.span layout transition={springy} className="size-5 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.25)]" />
      </button>
    </div>
  );
}

/** A knob on a rail. */
export function Slider({ value, onChange, onDone, label, disabled }: { value: number; onChange: (v: number) => void; onDone?: () => void; label: string; disabled?: boolean }) {
  return (
    <input type="range" aria-label={label} min={0} max={100} step={5} value={Math.round(value * 100)} disabled={disabled} aria-valuetext={`${Math.round(value * 100)} %`}
      onChange={(e) => onChange(Number(e.target.value) / 100)} onPointerUp={onDone} onKeyUp={onDone} className="slider w-full" style={{ "--at": `${value * 100}%` } as CSSProperties} />
  );
}

/** A small set of exclusive choices. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="flex max-w-full gap-1 overflow-x-auto rounded-lg bg-veil p-0.5 [scrollbar-width:none] in-data-game:well">
      {options.map((o) => (
        <label key={o.value} className={cx("relative grid min-h-9 flex-1 place-items-center whitespace-nowrap rounded-md px-2.5 text-sm font-medium transition-colors pointer-coarse:min-h-11 sm:px-4 has-focus-visible:outline-2 has-focus-visible:outline-accent", value === o.value ? "text-[var(--on-pick)]" : "text-soft hover:text-ink")}>
          <input type="radio" name={id} className="sr-only" checked={value === o.value} onChange={() => onChange(o.value)} />
          {value === o.value && <motion.span layoutId={id} transition={springy} className="picked absolute inset-0 rounded-md" />}
          <span className="relative flex items-center gap-2">{o.label}</span>
        </label>
      ))}
    </div>
  );
}

/** Centred on large screens, a sheet from below on phones. Traps focus, closes on Escape and outside click. */
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return createPortal(<AnimatePresence>{open && <Sheet {...{ onClose, title, wide }}>{children}</Sheet>}</AnimatePresence>, document.body);
}
function Sheet({ onClose, title, children, wide }: { onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // read while rendering, before any autoFocus inside moves it
  const opener = useRef(typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null));
  useEffect(() => {
    const el = box.current!;
    const before = opener.current;
    if (!el.contains(document.activeElement)) (el.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ?? el).focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); }
      if (e.key !== "Tab") return;
      const all = [...el.querySelectorAll<HTMLElement>("button, a[href], input, textarea, select, [tabindex='0']")].filter((n) => !n.hasAttribute("disabled") && n.offsetParent);
      const first = all[0], last = all.at(-1);
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    el.addEventListener("keydown", key);
    return () => { el.removeEventListener("keydown", key); before?.focus?.(); };
  }, []);
  return (
    <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-[rgb(var(--shade)/0.4)] sm:items-center sm:p-6"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div ref={box} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}
        className={cx("gel relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-raised pb-[env(safe-area-inset-bottom)] outline-none sm:rounded-2xl", wide ? "sm:max-w-2xl" : "sm:max-w-md")}
        initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.28, ease: flow }}>
        <header className="flex items-center justify-between gap-4 py-3 pl-6 pr-3">
          <h2 id={id} className="text-lg font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X /></IconButton>
        </header>
        <div className="overflow-y-auto overscroll-contain px-6 pb-6">{children}</div>
      </motion.div>
    </motion.div>
  );
}

/** Asks before something that can't be undone. `action` names what happens. */
export function Confirm({ open, onClose, title, body, action, look = "bad", onConfirm }: { open: boolean; onClose: () => void; title: string; body: ReactNode; action: string; look?: "bad" | "lit"; onConfirm: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <p className="text-soft">{body}</p>
      <div className="mt-6 flex gap-3">
        <Button look="quiet" className="flex-1" onClick={onClose}>Cancel</Button>
        <Button look={look} className="flex-1" busy={busy} data-autofocus onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}>{action}</Button>
      </div>
    </Dialog>
  );
}

/** A menu anchored to its trigger. Arrow keys move, Escape closes. */
const MenuClose = createContext<() => void>(() => {});
/** For things in a menu that aren't a MenuItem. */
export const useMenuClose = () => useContext(MenuClose);
export function Menu({ trigger, children, align = "end" }: { trigger: (p: { onClick: () => void; "aria-expanded": boolean; "aria-haspopup": "menu" }) => ReactNode; children: ReactNode; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    root.current!.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const shut = () => { setOpen(false); root.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus({ preventScroll: true }); };
  return (
    <div ref={root} className="relative" onKeyDown={(e) => {
      if (!open) return;
      if (e.key === "Escape" || e.key === "Tab") { e.stopPropagation(); shut(); }
      const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!by) return;
      e.preventDefault();
      e.stopPropagation();
      const items = [...root.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
      const i = items.indexOf(document.activeElement as HTMLElement);
      items.at((i + by) % items.length)?.focus();
    }}>
      {trigger({ onClick: () => { setUp(root.current!.getBoundingClientRect().bottom > innerHeight - 260); setOpen((o) => !o); }, "aria-expanded": open, "aria-haspopup": "menu" })}
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.16, ease: flow }}
            style={{ transformOrigin: `${up ? "bottom" : "top"} ${align === "end" ? "right" : "left"}` }}
            className={cx("lifted absolute z-40 min-w-48 rounded-xl bg-raised p-1", up ? "bottom-full mb-1" : "top-full mt-1", align === "end" ? "right-0" : "left-0")}>
            <MenuClose value={shut}>{children}</MenuClose>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
export function MenuItem({ children, onSelect, bad, icon }: { children: ReactNode; onSelect: () => void; bad?: boolean; icon?: ReactNode }) {
  const close = useContext(MenuClose);
  return (
    <button type="button" role="menuitem" tabIndex={-1} onClick={() => { close(); onSelect(); }}
      className={cx("flex min-h-9 w-full items-center gap-3 whitespace-nowrap rounded-lg px-3 text-left text-[0.94rem] pointer-coarse:min-h-11 hover:bg-press focus:bg-press focus:outline-none [&_svg]:size-4.5", bad ? "text-bad" : "text-ink")}>
      {icon}{children}
    </button>
  );
}

/** A headline that fades in, once. `onDone` runs when it can be read. */
export function Words({ text, className, delay = 0, as: Tag = "p", onDone }: { text: string; className?: string; delay?: number; as?: "h1" | "h2" | "p" | "span"; onDone?: () => void }) {
  return <Tag className={className}><motion.span key={text} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35, delay }} onAnimationComplete={onDone}>{text}</motion.span></Tag>;
}

export function Copied({ show }: { show: boolean }) {
  return <AnimatePresence>{show && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="text-good"><Check className="size-5" /></motion.span>}</AnimatePresence>;
}
