"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Cell, useBlob } from "@/components/blob/stage";
import { Plane } from "@/components/depth";
import { Button, cx, flow, Words } from "@/components/ui";
import { useApp } from "@/lib/app";
import { useKeyboardInset, useMedia } from "@/lib/chat/media";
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
  const blob = useBlob();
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

  // Going from one conversation to another sends a ring through the body.
  const was = useRef(openId);
  useEffect(() => { if (was.current !== openId) blob.pulse(0.35); was.current = openId; }, [blob, openId]);
  const home = !openId;

  return (
    <div className="fixed inset-x-0 top-0 flex h-[calc(100dvh-var(--keyboard,0px))] p-3 md:gap-[clamp(3rem,4.6vw,4.5rem)] md:p-[clamp(1.75rem,4.6vmin,3rem)]">
      <Cell name="list" role="complementary" aria-label="Conversation list" className={cx("h-full w-full shrink-0 transition-[opacity,visibility,transform] duration-500 ease-flow md:w-[17.5rem] lg:w-[21rem]", openId && "max-md:invisible max-md:scale-90 max-md:opacity-0")}>
        <ConversationList openId={openId} phone={phone} />
      </Cell>
      <main className={cx("relative grid h-full min-w-0 flex-1 max-md:absolute max-md:inset-0 max-md:p-3", home && "place-items-center max-md:pointer-events-none")}>
        {/* The same chamber: a sphere that holds a greeting, or the room of the open conversation. */}
        <Cell name="main" from="list" round={home} off={phone && home} className={home ? "aspect-square w-[min(100%,78dvh)] max-md:hidden" : "size-full"}>
        <AnimatePresence initial={false}>
          <motion.div key={openId ?? "home"} className="absolute inset-0" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.12 } }} transition={{ duration: 0.5, delay: 0.14, ease: flow }}>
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
        </Cell>
      </main>
      {wide && c && <DetailsPanel c={c} open={details} onClose={() => setDetails(false)} />}
    </div>
  );
}

/** Nothing open: a sphere holds the words. Phones show the list instead. */
function Home() {
  const { community } = useApp();
  const status = useChat((s) => s.status);
  const empty = useChat((s) => s.items.length === 0);
  return (
    <Plane follow={9} className="grid h-full place-content-center justify-items-center gap-4 px-[14%] text-center">
      <Words as="h2" text={community?.welcome_message || "You made it in. Say something."} className="wide max-w-[14ch] text-[clamp(1.9rem,3.6vw,3.6rem)]" />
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
