"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Eye, EyeOff } from "lucide-react";
import { Button, Field, IconButton, flow } from "@/components/ui";
import { wait } from "@/lib/errors";
import { signIn, signUp, type AuthResult } from "./actions";
import { check, cleanCode, cleanName, formatCode, rewrite, strength, type Name, type Values } from "./rules";
import { Word, type WordHandle } from "./word";

type Mode = "in" | "join";
type Problem = { at: Name | "form"; text: string };
const less = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function explain({ status, retryAfter }: AuthResult, mode: Mode): Problem {
  switch (status) {
    case "wrong_credentials": return { at: "password", text: "That username and password don't match." };
    case "invalid_invitation": return { at: "code", text: "This invitation doesn't work. It may be mistyped, used up or expired." };
    case "invalid_username": return { at: "username", text: "Use 3 to 20 letters, numbers or underscores." };
    case "username_taken": return { at: "username", text: "That username is taken. Try another." };
    case "weak_password": return { at: "password", text: "That password is too easy to guess or too long. Try a different one." };
    case "try_again": return { at: "username", text: "That username or invitation was taken a moment ago. Try another username." };
    case "rate_limited": return { at: "form", text: `Too many tries. You can try again in ${wait(retryAfter ?? 60)}.` };
    case "closed": return { at: "form", text: "Blob isn't taking new members right now. Try your invitation again later." };
    case "suspended": return { at: "form", text: "This account is suspended, so you can't sign in with it." };
    default: return { at: "form", text: `Blob can't be reached right now. Your ${mode === "in" ? "details are" : "invitation is"} still here, so try again in a moment.` };
  }
}

export function Door({ invite }: { invite: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(invite ? "join" : "in");
  const [v, setV] = useState<Values>({ code: formatCode(cleanCode(invite)), username: "", password: "" });
  const [errors, setErrors] = useState<Partial<Record<Name | "form", string>>>({});
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState<{ y: number; less: boolean } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const word = useRef<WordHandle>(null);
  const joining = mode === "join";

  const box = (name: Name) => form.current?.elements.namedItem(name) as HTMLInputElement | null;
  const focus = (name: Name) => box(name)?.focus();

  useEffect(() => {
    // The code is a secret: it leaves the address bar and the history as soon as it is in the form.
    if (invite) history.replaceState(null, "", "/enter");
    // On a phone the keyboard would cover the page before it has been seen.
    if (matchMedia("(hover: hover) and (pointer: fine)").matches) box("username")?.focus({ preventScroll: true });
  }, [invite]);

  // Focus follows the switch, after the new fields exist.
  const switched = useRef(false);
  useEffect(() => {
    if (!switched.current) return;
    switched.current = false;
    const code = box("code");
    if (joining && code && !code.value) code.focus({ preventScroll: true });
    else if (ready) focus("password");
    else box("username")?.focus({ preventScroll: true });
  }, [joining, ready]);

  function turn(to: Mode, account = false) {
    switched.current = true;
    setMode(to);
    setReady(account);
    setErrors({});
    setShown(false);
  }
  function set(name: Name, value: string) {
    setV((s) => ({ ...s, [name]: value }));
    setErrors((e) => (e[name] || e.form ? { ...e, [name]: undefined, form: undefined } : e));
    word.current?.tap();
  }
  function leaveField(name: Name) {
    // An empty box someone merely passed through is not a mistake yet.
    if (v[name] && !busy) setErrors((e) => ({ ...e, [name]: e[name] ?? check(name, v, joining) ?? undefined }));
  }
  function refuse(found: Partial<Record<Name | "form", string>>) {
    setErrors(found);
    const first = (["code", "username", "password"] as const).find((n) => found[n]);
    const el = first ? box(first) : null;
    el?.focus();
    if (el && first === "password") el.select();
    if (!less()) (el?.parentElement ?? form.current)?.animate(
      [0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 420, easing: "ease-out" });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || leaving) return;
    const found: Partial<Record<Name, string>> = {};
    for (const name of ["code", "username", "password"] as const) {
      const problem = check(name, v, joining);
      if (problem) found[name] = problem;
    }
    if (Object.keys(found).length) return refuse(found);
    setBusy(true);
    setErrors({});
    let result: AuthResult;
    try {
      result = joining ? await signUp(v.username, v.password, v.code) : await signIn(v.username, v.password);
    } catch {
      result = { status: "unavailable" };
    }
    if (result.status === "ok") return enter();
    setBusy(false);
    if (result.status === "created") return turn("in", true);
    const problem = explain(result, mode);
    refuse({ [problem.at]: problem.text });
  }

  const late = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(late.current), []);
  function enter() {
    try { sessionStorage.setItem("blob:entrance", "1"); } catch { /* It just opens without the arrival. */ }
    (document.activeElement as HTMLElement | null)?.blur();
    const quick = less();
    setLeaving({ y: scrollY + innerHeight / 2, less: quick });
    late.current = setTimeout(() => {
      router.replace("/");
      late.current = setTimeout(() => location.assign("/"), 8000);
    }, quick ? 200 : 900);
  }

  const cue = strength(v.password, v.username);
  return (
    <MotionConfig reducedMotion="user">
      <motion.main className="mx-auto grid min-h-dvh w-full max-w-[110rem] content-start gap-x-[6vw] gap-y-[clamp(1.5rem,6dvh,4rem)] overflow-x-clip px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.75rem,env(safe-area-inset-top))] sm:px-12 lg:grid-cols-[minmax(0,1fr)_23rem] lg:content-stretch lg:items-center lg:px-[5vw] lg:py-12"
        style={{ transformOrigin: leaving ? `50% ${leaving.y}px` : undefined }} inert={!!leaving}
        animate={leaving ? (leaving.less ? { opacity: 0 } : { scale: 0.015, opacity: [1, 0.9, 0], filter: "blur(14px)" }) : undefined}
        transition={leaving?.less ? { duration: 0.2 } : { duration: 0.85, ease: [0.6, 0, 0.7, 0.2] }}>
        <div className="mx-auto w-full max-w-sm [container-type:inline-size] sm:max-w-md lg:mx-0 lg:max-w-none">
          <Word ref={word} busy={busy} className="text-[min(50cqw,24dvh)] text-ink lg:text-[min(48cqw,72dvh)]" />
        </div>

        <div className="mx-auto w-full max-w-sm sm:max-w-md">
          <form ref={form} method="post" onSubmit={submit} noValidate aria-busy={busy}>
            <div className="mb-6 px-5">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={mode + ready} initial={{ opacity: 0, y: 8, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -6, filter: "blur(6px)" }} transition={{ duration: 0.22 }}>
                  <h1 className="wide text-3xl">{joining ? "Join Blob" : "Sign in"}</h1>
                  <p className="mt-2 text-soft" role={ready ? "status" : undefined}>
                    {joining ? "Someone here invited you." : ready ? "Your account is ready. Sign in to come inside." : "A private place to talk, by invitation."}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            <AnimatePresence initial={false}>
              {joining && (
                <motion.div key="code" initial={{ height: 0, opacity: 0, overflow: "hidden" }} animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }} exit={{ height: 0, opacity: 0, overflow: "hidden" }}
                  transition={{ duration: 0.5, ease: flow }}>
                  <div className="pb-4">
                    <Field label="Invitation code" name="code" value={v.code} error={errors.code} readOnly={busy} required placeholder="XXXX-XXXX-XXXX-XXXX"
                      autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} className="tabular-nums tracking-wide"
                      onChange={(e) => set("code", rewrite(e.currentTarget, cleanCode, formatCode))} onBlur={() => leaveField("code")} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="grid gap-4">
              <Field label="Username" name="username" value={v.username} error={errors.username} readOnly={busy} required
                hint={joining ? <span className="text-soft">3 to 20 letters, numbers or underscores</span> : undefined}
                autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                onChange={(e) => set("username", rewrite(e.currentTarget, cleanName))} onBlur={() => leaveField("username")} />
              <Field label="Password" name="password" type={shown ? "text" : "password"} value={v.password} error={errors.password} readOnly={busy} required
                hint={joining ? <Cue {...cue} /> : undefined}
                autoComplete={joining ? "new-password" : "current-password"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                onChange={(e) => set("password", e.currentTarget.value)} onBlur={() => leaveField("password")}
                end={<IconButton label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>{shown ? <EyeOff /> : <Eye />}</IconButton>} />
            </div>

            <AnimatePresence initial={false}>
              {errors.form && (
                <motion.p key="problem" role="alert" className="overflow-hidden px-5 text-sm text-bad" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: flow }}>
                  <span className="block pt-4">{errors.form}</span>
                </motion.p>
              )}
            </AnimatePresence>

            <Button type="submit" busy={busy} className="mt-6 w-full">{joining ? "Join" : "Sign in"}</Button>
            <Button look="bare" className="mt-2" disabled={busy} onClick={() => turn(joining ? "in" : "join")}>{joining ? "I already have an account" : "I have an invitation"}</Button>
            <p className="mt-4 px-5 text-center text-sm text-soft text-pretty">
              {joining ? "There's no email here, so a lost password can't be reset. Keep it somewhere safe." : "Blob has no email address for you, so a lost password can't be reset."}
            </p>
          </form>
        </div>
      </motion.main>

      {leaving && !leaving.less && (
        <motion.div aria-hidden className="pointer-events-none fixed left-1/2 top-1/2 -ml-1.5 -mt-1.5 size-3 rounded-full bg-fill blur-[2px]"
          initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: [0, 1.8, 0.8, 1.1] }} transition={{ delay: 0.5, duration: 0.7, ease: "easeOut" }} />
      )}
      {leaving && <p role="status" className="sr-only">You&apos;re in</p>}
    </MotionConfig>
  );
}

/** The words themselves widen as the password gets stronger. */
function Cue({ level, text }: { level: number; text: string }) {
  return <span className="inline-block text-soft transition-[font-stretch,color] duration-500 ease-flow" style={{ fontStretch: `${Math.round(82 + level * 50)}%`, color: level === 1 ? "var(--good)" : undefined }}>{text}</span>;
}
