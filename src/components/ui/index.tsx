"use client";
import {
  Fragment, createContext, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useMotionValue, useSpring } from "motion/react";
import { Check, X } from "lucide-react";

export const cx = (...c: unknown[]) => c.filter((x) => typeof x === "string" && x).join(" ");
export const flow = [0.22, 1, 0.36, 1] as const;
export const springy = { type: "spring", stiffness: 380, damping: 30 } as const;

/** Leans towards a mouse that comes near. Does nothing on touch or when motion is reduced. */
export function Magnetic({ children, pull = 0.22, className }: { children: ReactNode; pull?: number; className?: string }) {
  const x = useSpring(useMotionValue(0), { stiffness: 220, damping: 16 });
  const y = useSpring(useMotionValue(0), { stiffness: 220, damping: 16 });
  return (
    <motion.span className={cx("inline-flex", className)} style={{ x, y }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || document.documentElement.hasAttribute("data-calm") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left - r.width / 2) * pull);
        y.set((e.clientY - r.top - r.height / 2) * pull);
      }}
      onPointerLeave={() => { x.set(0); y.set(0); }}>
      {children}
    </motion.span>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: "lit" | "quiet" | "bare" | "bad"; busy?: boolean; size?: "md" | "sm" };
export function Button({ look = "lit", busy, size = "md", className, children, disabled, type = "button", ...rest }: ButtonProps) {
  const button = (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined}
      className={cx(
        "relative inline-flex w-full select-none items-center justify-center gap-2 rounded-full font-medium transition-[background-color,box-shadow,opacity,translate] duration-200 ease-flow active:translate-y-[3px] disabled:opacity-50",
        size === "md" ? "min-h-12 px-6" : "min-h-11 px-4 text-sm",
        look === "lit" && "lit key-lit",
        look === "quiet" && "key bg-press text-ink",
        look === "bare" && "text-soft hover:bg-press hover:text-ink",
        look === "bad" && "key bg-bad text-[#4a0016]", className)}
      {...rest}>
      <span className={cx("inline-flex items-center gap-2", busy && "opacity-0")}>{children}</span>
      {busy && <span className="absolute inset-0 grid place-items-center"><Dots /></span>}
    </button>
  );
  return look === "lit" ? <Magnetic pull={0.12} className={className?.match(/\b(w-full|flex-1)\b/)?.[0]}>{button}</Magnetic> : button;
}

export function IconButton({ label, className, children, active, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={cx("grid size-11 shrink-0 place-items-center rounded-full transition-[background-color,color,scale] duration-300 ease-flow hover:bg-press hover:text-ink active:scale-90 disabled:opacity-40 [&_svg]:size-5",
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
        <motion.i key={i} className="size-1.5 rounded-full bg-current" animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.15, 0.8] }}
          transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.16, ease: "easeInOut" }} />
      ))}
    </span>
  );
}

const fieldLook = "well w-full rounded-3xl bg-veil px-5 text-ink placeholder:text-faint outline-none transition-shadow duration-500 ease-flow focus:shadow-[0_0_0_2px_var(--accent),0_0_44px_-6px_rgb(var(--glow)/0.6)] aria-invalid:shadow-[0_0_0_2px_var(--bad)]";
type Shared = { label: string; hint?: ReactNode; error?: string | null; end?: ReactNode; hideLabel?: boolean };
function Frame({ id, label, hint, error, hideLabel, children }: Shared & { id: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "px-5 text-sm text-soft"}>{label}</label>
      {children}
      {(error || hint) && <p id={id + "-note"} role={error ? "alert" : undefined} className={cx("px-5 text-sm", error ? "text-bad" : "text-faint")}>{error || hint}</p>}
    </div>
  );
}
export function Field({ label, hint, error, end, hideLabel, className, ...rest }: Shared & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Frame {...{ id, label, hint, error, hideLabel }}>
      <div className="relative">
        <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? id + "-note" : undefined}
          className={cx(fieldLook, "h-13", end && "pr-14", className)} {...rest} />
        {end && <div className="absolute inset-y-0 right-1 flex items-center">{end}</div>}
      </div>
    </Frame>
  );
}
export function TextArea({ label, hint, error, hideLabel, className, ...rest }: Shared & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <Frame {...{ id, label, hint, error, hideLabel }}>
      <textarea id={id} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? id + "-note" : undefined}
        className={cx(fieldLook, "resize-none py-3.5", className)} {...rest} />
    </Frame>
  );
}

export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex min-h-12 items-center justify-between gap-6">
      <label htmlFor={id} className={cx("grid flex-1", disabled && "opacity-60")}><span>{label}</span>{hint && <span className="text-sm text-faint">{hint}</span>}</label>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cx("flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-[background-color,box-shadow] duration-500 ease-flow disabled:opacity-50", checked ? "justify-end bg-good/80 glow" : "well justify-start bg-line")}>
        <motion.span layout transition={springy} className="size-6 rounded-full bg-white shadow-[inset_0_-3px_4px_rgb(90_0_150/0.22),0_3px_6px_rgb(40_0_70/0.4)]" />
      </button>
    </div>
  );
}

/** A drop of light on a rail. */
export function Slider({ value, onChange, onDone, label, disabled }: { value: number; onChange: (v: number) => void; onDone?: () => void; label: string; disabled?: boolean }) {
  return (
    <input type="range" aria-label={label} min={0} max={100} step={5} value={Math.round(value * 100)} disabled={disabled} aria-valuetext={`${Math.round(value * 100)} %`}
      onChange={(e) => onChange(Number(e.target.value) / 100)} onPointerUp={onDone} onKeyUp={onDone} className="slider w-full" style={{ "--at": `${value * 100}%` } as CSSProperties} />
  );
}

/** A small set of exclusive choices; light slides to the chosen one. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="flex max-w-full gap-1 overflow-x-auto rounded-full bg-veil p-1 well">
      {options.map((o) => (
        <label key={o.value} className={cx("relative grid min-h-11 flex-1 place-items-center whitespace-nowrap rounded-full px-2.5 text-sm font-medium transition-colors sm:px-4 has-focus-visible:outline-2 has-focus-visible:outline-accent", value === o.value ? "text-on-fill" : "text-soft hover:text-ink")}>
          <input type="radio" name={id} className="sr-only" checked={value === o.value} onChange={() => onChange(o.value)} />
          {value === o.value && <motion.span layoutId={id} transition={springy} className="lit glow absolute inset-0 rounded-full" />}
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
    <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-[rgb(var(--shade)/0.5)] sm:items-center sm:p-6"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div ref={box} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}
        className={cx("gel relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[2.75rem] bg-raised pb-[env(safe-area-inset-bottom)] outline-none sm:rounded-[2.75rem]", wide ? "sm:max-w-2xl" : "sm:max-w-md")}
        style={{ transformPerspective: 1100, transformOrigin: "50% 100%" }}
        initial={{ y: 60, z: -260, rotateX: 24, opacity: 0 }} animate={{ y: 0, z: 0, rotateX: 0, opacity: 1 }} exit={{ y: 40, z: -160, rotateX: 14, opacity: 0, transition: { duration: 0.25, ease: flow } }} transition={{ duration: 0.6, ease: flow }}>
        <header className="flex items-center justify-between gap-4 py-4 pl-7 pr-4">
          <h2 id={id} className="text-xl font-medium">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X /></IconButton>
        </header>
        <div className="overflow-y-auto overscroll-contain px-7 pb-7">{children}</div>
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
          <motion.div role="menu" initial={{ opacity: 0, scale: 0.92, rotateX: up ? 28 : -28 }} animate={{ opacity: 1, scale: 1, rotateX: 0 }} exit={{ opacity: 0, scale: 0.95, rotateX: up ? 14 : -14 }} transition={{ duration: 0.22, ease: flow }}
            style={{ transformPerspective: 700, transformOrigin: `${up ? "bottom" : "top"} ${align === "end" ? "right" : "left"}` }}
            className={cx("lifted absolute z-40 min-w-48 rounded-3xl bg-raised p-1.5", up ? "bottom-full mb-1" : "top-full mt-1", align === "end" ? "right-0" : "left-0")}>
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
      className={cx("flex min-h-11 w-full items-center gap-3 whitespace-nowrap rounded-[1.2rem] px-4 text-left hover:bg-press focus:bg-press focus:outline-none [&_svg]:size-4.5", bad ? "text-bad" : "text-ink")}>
      {icon}{children}
    </button>
  );
}

/** Words condense out of light one after another. Screen readers get the plain sentence. */
export function Words({ text, className, delay = 0, as: Tag = "p", onDone }: { text: string; className?: string; delay?: number; as?: "h1" | "h2" | "p" | "span"; onDone?: () => void }) {
  const words = text.split(" ");
  return (
    <Tag className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden key={text}>
        {words.map((w, i) => (
          // the space sits outside, so it never counts toward the line's width
          <Fragment key={i}><motion.span className="inline-block" initial={{ opacity: 0, y: "0.35em", filter: "blur(14px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 0.9, delay: delay + i * 0.075, ease: flow }} onAnimationComplete={i === words.length - 1 ? onDone : undefined}>
            {w}
          </motion.span>{" "}</Fragment>
        ))}
      </span>
    </Tag>
  );
}

export function Copied({ show }: { show: boolean }) {
  return <AnimatePresence>{show && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="text-good"><Check className="size-5" /></motion.span>}</AnimatePresence>;
}
