"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useStation } from "@/components/blob/stage";
import { Plane } from "@/components/depth";
import { Button, cx, flow, Words } from "@/components/ui";
import { useApp } from "@/lib/app";
import { useKeyboardInset, useMedia, useWidth } from "@/lib/chat/media";
import { leave, replace } from "@/lib/chat/nav";
import { ChatProvider, useChat, useStore } from "@/lib/chat/store";
import { useLiveEvent } from "@/lib/realtime";
import { ThreadLoading, Trouble } from "./bits";
import { ConversationList } from "./list";
import { DetailsPanel, Thread } from "./thread";

export function Talk() {
  return <ChatProvider><Shell /></ChatProvider>;
}

function Shell() {
  const { toast } = useApp();
  const store = useStore();
  const path = usePathname();
  const openId = /^\/c\/([^/]+)/.exec(path)?.[1] ?? null;
  const c = useChat((s) => (openId ? s.items.find((x) => x.id === openId) : undefined));
  const status = useChat((s) => s.status);
  const missing = useChat((s) => !!openId && !!s.missing[openId]);
  const phone = useMedia("(max-width: 767.98px)");
  const wide = useMedia("(min-width: 1280px)");
  const width = useWidth();
  const [details, setDetails] = useState(false);
  useKeyboardInset();
  useTitleCount();

  useEffect(() => { store.setOpen(openId); return () => store.setOpen(null); }, [store, openId]);
  useEffect(() => { if (!matchMedia("(min-width: 1280px)").matches) setDetails(false); }, [openId]);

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

  const side = details && wide && c ? 340 : 0;
  const left = phone ? 0 : width >= 1024 ? 340 : 280;
  const middle = (left + (width - left - side) / 2) / width;
  useStation(openId ? { x: middle, y: 1.02, size: 0.5, stretch: 2.6, intensity: 0.32 }
    : phone ? { x: 0.5, y: 1.02, size: 0.75, stretch: 1.6, intensity: 0.45 }
    : { x: middle, y: 0.48, size: 0.66, stretch: 1.15, intensity: 0.76 });

  return (
    <div className="fixed inset-x-0 top-0 flex h-[calc(100dvh-var(--keyboard,0px))] overflow-hidden">
      <aside aria-label="Conversation list" className={cx("h-full w-full shrink-0 transition-[opacity,visibility,transform] duration-500 ease-flow md:w-[17.5rem] md:p-3 lg:w-[21.25rem] lg:p-4", openId && "max-md:invisible max-md:opacity-0 max-md:[transform:perspective(900px)_translateZ(-220px)_rotateY(12deg)]")}>
        <Plane turn={phone ? 0 : 7} follow={phone ? 0 : 3} origin="0% 50%" className="h-full md:sheet md:rounded-[2.25rem]">
          <ConversationList openId={openId} phone={phone} />
        </Plane>
      </aside>
      <main className={cx("relative h-full min-w-0 flex-1 max-md:absolute max-md:inset-0", !openId && "max-md:pointer-events-none")}>
        <AnimatePresence initial={false}>
          <motion.div key={openId ?? "home"} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.16 } }} transition={{ duration: 0.4, ease: flow }}>
            {!openId ? <Home />
              : c ? <Thread c={c} phone={phone} wide={wide} details={details} onDetails={setDetails} />
              : missing ? (
                <div className="grid h-full place-content-center justify-items-center gap-6 px-6 text-center">
                  <p className="wide max-w-md text-3xl">This conversation isn't available</p>
                  <p className="max-w-sm text-soft">It may be gone, or you're not part of it.</p>
                  <div className="flex gap-3"><Button look="quiet" className="w-auto!" onClick={() => store.setOpen(openId)}>Try again</Button><Button className="w-auto!" onClick={leave}>Back to conversations</Button></div>
                </div>
              ) : status === "error" ? <Trouble className="h-full content-center" onRetry={() => void store.refresh()}>This conversation didn't load.</Trouble>
              : <ThreadLoading />}
          </motion.div>
        </AnimatePresence>
      </main>
      {wide && c && <DetailsPanel c={c} open={details} onClose={() => setDetails(false)} />}
    </div>
  );
}

/** Nothing open: the Blob itself holds the words. Phones show the list instead. */
function Home() {
  const { community } = useApp();
  const status = useChat((s) => s.status);
  const empty = useChat((s) => s.items.length === 0);
  return (
    <Plane follow={9} className="grid h-full place-content-center justify-items-center gap-4 px-10 text-center max-md:hidden">
      <Words as="h2" text={community?.welcome_message || "You made it in. Say something."} className="wide max-w-[16ch] text-4xl lg:text-5xl" />
      {status === "ready" && <p className="max-w-[26ch] text-balance text-ink">{empty ? "Search for someone on the left to start talking." : "Pick a conversation, or find someone new."}</p>}
    </Plane>
  );
}

/** Total unread in the tab's title. */
function useTitleCount() {
  const total = useChat((s) => s.items.reduce((n, c) => n + c.unread, 0));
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
