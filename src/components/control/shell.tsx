"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import { useStation } from "@/components/blob/stage";
import { Plane } from "@/components/depth";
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
  useStation({ x: 0.98, y: 0.02, size: 0.75, intensity: 0.28 });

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

  return (
    <div className="relative mx-auto min-h-dvh w-full max-w-6xl px-5 pb-[max(6rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-8 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-16 lg:pt-12">
      <div className="lg:sticky lg:top-12 lg:self-start">
        <Plane turn={wide ? 9 : 0} follow={wide ? 4 : 0} origin="0% 50%" className="lg:sheet lg:rounded-[2.25rem] lg:px-6 lg:py-5">
        <Link href="/" className="inline-flex min-h-11 items-center rounded-full text-sm text-soft transition-colors hover:text-ink">Back to messages</Link>
        <nav aria-label="Control room" className="-mx-5 sm:-mx-8 lg:mx-0 lg:mt-4">
          <ul ref={line} className="relative flex gap-1 overflow-x-auto px-3 py-3 [scrollbar-width:none] sm:px-6 lg:-ml-5 lg:flex-col lg:overflow-visible lg:p-0">
            {openTo(access).map((s) => {
              const now = s.href === path;
              return (
                <li key={s.href} className="shrink-0">
                  <Link href={s.href} aria-current={now ? "page" : undefined}
                    className={cx("relative flex min-h-11 items-center rounded-full px-5 text-lg transition-colors duration-500", now ? "font-medium text-ink" : "text-soft hover:text-ink")}>
                    {now && <motion.span aria-hidden layoutId="control-here" transition={springy} className="pool absolute -inset-x-2 -inset-y-3" />}
                    <span className="relative">{s.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        </Plane>
      </div>
      <main className="min-w-0 pt-6 lg:pt-1">{children}</main>
    </div>
  );
}
