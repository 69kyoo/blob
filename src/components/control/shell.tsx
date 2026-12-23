"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import { Cell } from "@/components/blob/stage";
import { usePlace } from "@/components/world/world";
import { cx, springy } from "@/components/ui";
import { useApp } from "@/lib/app";
import { useMedia } from "@/lib/chat/media";
import { SECTIONS, allowed, openTo, type Section } from "./sections";

export function Shell({ children }: { children: ReactNode }) {
  const { access, refreshAccess } = useApp();
  const path = usePathname();
  const router = useRouter();
  usePlace("observatory");
  const line = useRef<HTMLUListElement>(null);
  const wide = useMedia("(min-width: 1024px)");

  const here = Object.values<Section>(SECTIONS).find((s) => s.href === path);
  const lost = !!here && !allowed(access, here);
  // A role can change while the page is open. The server then decides where to go.
  useEffect(() => {
    if (!lost) return;
    void refreshAccess().catch(() => {});
    router.refresh();
  }, [lost, refreshAccess, router]);

  // On phones the words scroll sideways; keep the current one in view without moving the page.
  useEffect(() => {
    const ul = line.current, li = ul?.querySelector<HTMLElement>("[aria-current]")?.parentElement;
    if (ul && li) ul.scrollTo({ left: li.offsetLeft - (ul.clientWidth - li.clientWidth) / 2, behavior: "smooth" });
  }, [path]);

  const places = (
    <>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-full text-sm text-soft transition-colors hover:text-ink">Back to messages</Link>
        <nav aria-label="Control room" className="-mx-6 sm:-mx-10 lg:mx-0 lg:mt-4">
          <ul ref={line} className="relative flex gap-1 overflow-x-auto px-4 py-3 [scrollbar-width:none] sm:px-8 lg:-mx-4 lg:flex-col lg:overflow-visible lg:p-0">
            {openTo(access).map((s) => {
              const now = s.href === path;
              return (
                <li key={s.href} className="shrink-0" data-tether={now ? "" : undefined}>
                  <Link href={s.href} aria-current={now ? "page" : undefined}
                    className={cx("relative flex min-h-11 items-center rounded-full px-5 text-lg transition-colors duration-500", now ? "font-medium text-ink" : "text-soft hover:text-ink")}>
                    {now && <motion.span aria-hidden layoutId="control-here" transition={springy} className="absolute inset-0 rounded-full bg-press solid" />}
                    <span className="relative">{s.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
    </>
  );
  return (
    <div className="fixed inset-0 flex justify-center p-3 md:p-[clamp(1.75rem,6.5vmin,4.5rem)] lg:gap-[clamp(3rem,4.6vw,4.5rem)]">
      {wide && <Cell name="list" className="h-fit max-h-full w-[14.5rem] shrink-0 self-center overflow-y-auto px-9 py-9 [scrollbar-width:none]">{places}</Cell>}
      <Cell name="main" from="list" className="h-full max-w-[62rem] flex-1">
        <div className="fades h-full overflow-y-auto overscroll-contain px-6 pb-20 pt-[max(1.75rem,env(safe-area-inset-top))] sm:px-10 lg:px-[clamp(2.5rem,5vw,5.5rem)] lg:pt-14">
          {!wide && places}
          <main className="mx-auto min-w-0 max-w-4xl pt-6 lg:pt-1">{children}</main>
        </div>
      </Cell>
    </div>
  );
}
