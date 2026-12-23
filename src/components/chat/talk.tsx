"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Button, cx, Words } from "@/components/ui";
import { useApp } from "@/lib/app";
import { useKeyboardInset, useMedia } from "@/lib/chat/media";
import { go, leave, pathOf, replace } from "@/lib/chat/nav";
import { ChatProvider, useChat, useStore } from "@/lib/chat/store";
import { useLiveEvent } from "@/lib/realtime";
import { ThreadLoading, Trouble } from "./bits";
import { ConversationList } from "./list";
import { DetailsPanel, Thread } from "./thread";

const Casino = dynamic(() => import("@/components/casino/casino"), { ssr: false, loading: () => null });

export function Talk() {
  return <ChatProvider><Shell /></ChatProvider>;
}

function Shell() {
  const { toast, can } = useApp();
  const store = useStore();
  const path = usePathname();
  const casino = path === "/casino", allowed = can("casino.play");
  const openId = /^\/c\/([^/]+)/.exec(path)?.[1] ?? null;
  const c = useChat((s) => (openId ? s.items.find((x) => x.id === openId) : undefined));
  const status = useChat((s) => s.status);
  const missing = useChat((s) => !!openId && !!s.missing[openId]);
  const phone = useMedia("(max-width: 767.98px)");
  const wide = useMedia("(min-width: 1280px)");
  const [details, setDetails] = useState(false);
  const home = !openId;
  useKeyboardInset();
  useTitleCount();

  useEffect(() => { store.setOpen(openId); return () => store.setOpen(null); }, [store, openId]);
  useEffect(() => { if (!matchMedia("(min-width: 1280px)").matches) setDetails(false); }, [openId]);

  useEffect(() => { if (casino && !allowed) { replace("/"); toast("The casino isn't open to you"); } }, [casino, allowed, toast]);
  useLiveEvent("casino", ({ trade }) => { if (!casino && trade.status === "open" && trade.from !== store.me) toast("Someone in the casino offers you a trade"); });

  // Alt with the arrows walks through the conversations
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== "ArrowDown" && e.key !== "ArrowUp") || document.querySelector("[aria-modal=true]") || location.pathname === "/casino") return;
      const all = store.state.items, at = all.findIndex((x) => x.id === openId);
      const to = all[at < 0 ? 0 : at + (e.key === "ArrowDown" ? 1 : -1)];
      e.preventDefault();
      if (to) go(pathOf(to.id));
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [store, openId]);

  // back in the list: keep the keyboard's place
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!openId && last.current && (document.activeElement === document.body || !document.activeElement))
      document.querySelector<HTMLElement>(`[data-row="${CSS.escape(last.current)}"]`)?.focus({ preventScroll: true });
    last.current = openId;
  }, [openId]);

  const title = useRef<string | null>(null);
  title.current = c?.name ?? null;
  useLiveEvent("conversation", (e) => {
    if (!e.removed || e.id !== openId) return;
    toast(title.current ? `You were removed from ${title.current}` : "You were removed from this group");
    replace("/");
  });

  if (casino && allowed) return <Casino />;
  return (
    <div className="fixed inset-x-0 top-0 h-[calc(100dvh-var(--keyboard,0px))] md:p-4">
      <div data-sheet="" className="sheet relative mx-auto flex h-full max-w-[88rem]">
      <div role="complementary" aria-label="Conversation list" className={cx("min-h-0 shrink-0 bg-side max-md:size-full md:w-[18.5rem] md:border-r md:border-line lg:w-[21rem]", openId && "max-md:invisible")}>
        <ConversationList openId={openId} phone={phone} />
      </div>
      <main className={cx("relative min-w-0 flex-1 bg-raised max-md:absolute max-md:inset-0", home && "max-md:hidden")}>
        <AnimatePresence initial={false}>
          <motion.div key={openId ?? "home"} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0 } }} transition={{ duration: 0.2 }}>
            {!openId ? <Home />
              : c ? <Thread c={c} phone={phone} wide={wide} details={details} onDetails={setDetails} />
              : missing ? (
                <div className="grid h-full place-content-center justify-items-center gap-6 px-6 text-center">
                  <p className="wide max-w-md text-xl">This conversation isn't available</p>
                  <p className="max-w-sm text-soft">It may be gone, or you're not part of it.</p>
                  <div className="flex gap-3"><Button look="quiet" className="w-auto!" onClick={() => store.setOpen(openId)}>Try again</Button><Button className="w-auto!" onClick={leave}>Back to conversations</Button></div>
                </div>
              ) : status === "error" ? <Trouble className="h-full content-center" onRetry={() => void store.refresh()}>This conversation didn't load.</Trouble>
              : <ThreadLoading />}
          </motion.div>
        </AnimatePresence>
      </main>
      {wide && c?.kind === "group" && <DetailsPanel c={c} open={details} onClose={() => setDetails(false)} />}
      </div>
    </div>
  );
}

/** Nothing open. Phones show only the list. */
function Home() {
  const { community } = useApp();
  const status = useChat((s) => s.status);
  const empty = useChat((s) => s.items.length === 0);
  return (
    <div className="grid h-full place-content-center justify-items-center gap-2 px-8 text-center">
      <Words as="h2" text={community?.welcome_message || "You made it in. Say something."} className="wide line-clamp-3 max-w-md text-2xl" />
      {status === "ready" && <p className="text-balance text-soft">{empty ? "Search for someone to start talking." : "Pick a conversation, or find someone new."}</p>}
    </div>
  );
}

/** Total unread in the tab's title. */
function useTitleCount() {
  const total = useChat((s) => s.items.reduce((n, c) => n + (c.muted ? 0 : c.unread), 0));
  useEffect(() => {
    const plain = "Blob", text = total ? `(${total > 99 ? "99+" : total}) ${plain}` : plain;
    const set = () => { if (document.title !== text) document.title = text; };
    set();
    // the framework writes its own title whenever a page is refreshed
    const watch = new MutationObserver(set);
    watch.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => { watch.disconnect(); if (document.title === text) document.title = plain; };
  }, [total]);
}
