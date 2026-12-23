"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import { cx, springy } from "@/components/ui";
import { useApp } from "@/lib/app";
import { useMedia } from "@/lib/chat/media";
import { SECTIONS, allowed, openTo, type Section } from "./sections";

export function Shell({ children }: { children: ReactNode }) {
  const { access, refreshAccess } = useApp();
  const path = usePathname();
  const router = useRouter();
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
        <Link href="/" className="inline-flex min-h-9 items-center rounded-md text-sm text-soft transition-colors hover:text-ink">Back to messages</Link>
        <nav aria-label="Control room" className="-mx-5 sm:-mx-10 lg:mx-0 lg:mt-3">
          <ul ref={line} className="relative flex gap-0.5 overflow-x-auto px-3 py-2 [scrollbar-width:none] sm:px-8 lg:-mx-3 lg:flex-col lg:overflow-visible lg:p-0">
            {openTo(access).map((s) => {
              const now = s.href === path;
              return (
                <li key={s.href} className="shrink-0">
                  <Link href={s.href} aria-current={now ? "page" : undefined}
                    className={cx("relative flex min-h-10 items-center rounded-lg px-3 transition-colors pointer-coarse:min-h-11", now ? "font-medium text-ink" : "text-soft hover:text-ink")}>
                    {now && <motion.span aria-hidden layoutId="control-here" transition={springy} className="absolute inset-0 rounded-lg bg-press" />}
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
    <div className="fixed inset-0 md:p-4">
      <div data-sheet="" className="sheet mx-auto flex h-full max-w-[76rem]">
      {wide && <div className="h-full w-[15rem] shrink-0 overflow-y-auto border-r border-line bg-side px-6 py-6 [scrollbar-width:none]">{places}</div>}
      <div className="h-full min-w-0 flex-1 bg-raised">
        <div className="h-full overflow-y-auto overscroll-contain px-5 pb-20 pt-[max(1rem,env(safe-area-inset-top))] sm:px-10 lg:pt-9">
          {!wide && places}
          <main className="mx-auto min-w-0 max-w-3xl pt-5 lg:pt-1">{children}</main>
        </div>
      </div>
      </div>
    </div>
  );
}
