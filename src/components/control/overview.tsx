"use client";
import Link from "next/link";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import { TriangleAlert } from "lucide-react";
import { cx, flow } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import type { Overview as Numbers, Report } from "@/lib/types";
import { CATEGORIES, Loaded, count, useLoad, useNames, when } from "./bits";
import { SECTIONS, allowed } from "./sections";

export function Overview() {
  const { can } = useApp();
  const reviews = can("reports.review");
  const load = useLoad(() => Promise.all([api.overview(), reviews ? api.reports("open") : null]), String(reviews));
  return (
    <>
      <h1 className="sr-only">Overview</h1>
      <Loaded of={load} what="the overview" keep>{([o, reports]) => <Scene o={o} reports={reports} />}</Loaded>
    </>
  );
}

/** A number held by the light, like the word in the reference. */
const Held = ({ children }: { children: ReactNode }) => (
  <span className="relative isolate mx-[0.35em] inline-block px-[0.45em] text-white">
    <motion.span aria-hidden initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 1.2, ease: flow }}
      className="absolute -inset-x-[0.15em] -inset-y-[0.08em] -z-10 rounded-full" style={{
        background: "radial-gradient(34% 26% at 30% 17%, rgb(255 255 255 / 0.75), transparent), radial-gradient(70% 90% at 42% 26%, #C22BFF, #A800EE 60%, #7A00B4)",
        boxShadow: "inset 0 -0.09em 0.16em rgb(50 0 90 / 0.5), inset 0 0.02em 0.04em rgb(255 255 255 / 0.6), 0 0.22em 0.5em -0.08em rgb(var(--glow) / 0.65)" }} />
    {children}
  </span>
);
const N = ({ children }: { children: ReactNode }) => <strong className="font-medium text-ink">{children}</strong>;

function Scene({ o, reports }: { o: Numbers; reports: Report[] | null }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: flow }} className="grid gap-20">
      <section className="grid gap-8 pt-4">
        <p className="wide text-[clamp(2.25rem,8vw,4.75rem)] leading-[1.15]!">
          <Held>{o.members.toLocaleString()}</Held>{o.members === 1 ? "person is" : "people are"} in Blob.
        </p>
        <p className="max-w-2xl text-xl leading-relaxed text-soft sm:text-2xl sm:leading-relaxed">
          <N>{o.joined_week.toLocaleString()}</N> joined in the last week. <N>{count(o.writers_week, "person", "people")}</N> wrote something. <N>{count(o.messages_day, "message")}</N> went out in the last 24 hours.
          There {o.groups === 1 ? "is" : "are"} <N>{count(o.groups, "group")}</N>.
        </p>
      </section>
      <Attention o={o} reports={reports} />
      <Days daily={o.daily ?? []} />
      <section aria-labelledby="plan" className="grid gap-8">
        <h2 id="plan" className="text-xl font-medium">Room left on the free plan</h2>
        <Meter name="Database" used={o.database_bytes} limit={500 * 1024 ** 2} of="500 MB" risk="When it's full, nobody can send messages." />
        <Meter name="Pictures" used={o.storage_bytes} limit={1024 ** 3} of="1 GB" risk="When it's full, new pictures can't be uploaded." />
      </section>
    </motion.div>
  );
}

function Attention({ o, reports }: { o: Numbers; reports: Report[] | null }) {
  const { access } = useApp();
  const name = useNames((reports ?? []).flatMap((r) => [r.target_id]));
  const line = "flex min-h-11 items-center text-xl transition-colors";
  const Line = ({ to, children }: { to: keyof typeof SECTIONS; children: ReactNode }) => allowed(access, SECTIONS[to])
    ? <Link href={SECTIONS[to].href} className={cx(line, "w-fit rounded-xl underline decoration-line decoration-2 underline-offset-8 hover:text-accent hover:decoration-accent")}>{children}</Link>
    : <p className={line}>{children}</p>;
  return (
    <section aria-labelledby="attention" className="grid gap-3">
      <h2 id="attention" className="text-xl font-medium text-soft">Needs attention</h2>
      <Line to="reports">{o.open_reports ? `${count(o.open_reports, "open report")}` : "No open reports"}</Line>
      {!!reports?.length && (
        <ul className="mb-2 grid gap-1 text-soft">
          {reports.slice(0, 3).map((r) => <li key={r.id} className="break-words">{CATEGORIES[r.category]}, about {name(r.target_id)}, sent {when(r.created_at)}</li>)}
        </ul>
      )}
      <Line to="members">{o.restricted ? `${count(o.restricted, "member")} muted or suspended` : "Nobody is muted or suspended"}</Line>
      <Line to="invitations">{o.active_invitations ? `${count(o.active_invitations, "invitation")} can still be used` : "No invitations can be used right now"}</Line>
    </section>
  );
}

// The database counts days in UTC, so they are named in UTC too.
const dayText = (day: string, style: Intl.DateTimeFormatOptions) => new Date(day + "T00:00:00Z").toLocaleDateString(undefined, { ...style, timeZone: "UTC" });
const long = { weekday: "long", day: "numeric", month: "long" } as const;
const short = { day: "numeric", month: "short" } as const;

function Days({ daily }: { daily: Numbers["daily"] }) {
  const last = daily.length - 1;
  const [picked, setPicked] = useState<number | null>(null);
  const bars = useRef<HTMLDivElement>(null);
  if (last < 0) return null;
  const at = Math.min(picked ?? last, last);
  const most = Math.max(...daily.map((d) => d.count));
  const sum = daily.reduce((n, d) => n + d.count, 0);
  const now = daily[at]!;
  const move = (e: KeyboardEvent) => {
    const to = e.key === "ArrowLeft" ? at - 1 : e.key === "ArrowRight" ? at + 1 : e.key === "Home" ? 0 : e.key === "End" ? last : -1;
    if (to < 0 || to > last) return;
    e.preventDefault();
    setPicked(to);
    bars.current?.querySelectorAll("button")[to]?.focus();
  };
  return (
    <section aria-labelledby="days" className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h2 id="days" className="text-xl font-medium">Messages over 14 days</h2>
          <p className="text-soft">{sum ? `${count(sum, "message")} in total` : "Nobody has written anything in this time"}</p>
        </div>
        <p aria-hidden className="text-soft sm:text-right"><span className="block text-2xl font-medium text-ink">{now.count.toLocaleString()}</span>{at === last ? "Today so far" : dayText(now.day, long)}</p>
      </div>
      <div>
        <div ref={bars} role="group" aria-label="Messages per day. Use the arrow keys to move between days." onKeyDown={move} onPointerLeave={() => setPicked(null)} className="flex h-52 border-b border-line">
          {daily.map((d, i) => (
            <button key={d.day} type="button" tabIndex={i === at ? 0 : -1} aria-label={`${dayText(d.day, long)}${i === last ? ", so far" : ""}: ${count(d.count, "message")}`}
              onPointerEnter={() => setPicked(i)} onClick={() => setPicked(i)} onFocus={() => setPicked(i)}
              className="relative flex h-full min-w-0 flex-1 items-end justify-center rounded-t-lg">
              {i === at && <span aria-hidden className="pool absolute inset-x-[-60%] bottom-0 top-0" />}
              {d.count > 0 && (
                <motion.span aria-hidden initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.9, delay: i * 0.035, ease: flow }}
                  className={cx("relative w-[calc(100%-6px)] max-w-6 origin-bottom rounded-t-full bg-[linear-gradient(to_right,rgb(255_255_255/0.32),transparent_38%,rgb(50_0_90/0.38)),linear-gradient(to_bottom,var(--fill),color-mix(in_oklab,var(--fill)_55%,var(--paper)))] transition-[filter,box-shadow] duration-300", i === at && "glow brightness-115")}
                  style={{ height: `${Math.max(2, (d.count / most) * 96)}%` }} />
              )}
            </button>
          ))}
        </div>
        <div aria-hidden className="mt-2 flex justify-between text-sm text-soft"><span>{dayText(daily[0]!.day, short)}</span><span>Today</span></div>
      </div>
      <details className="text-soft">
        <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-full text-sm underline decoration-line decoration-2 underline-offset-4 hover:text-ink">Show the numbers</summary>
        <table className="mt-2 w-full max-w-sm text-left tabular-nums">
          <caption className="pb-2 text-left text-sm">Days run from midnight to midnight UTC.</caption>
          <thead className="sr-only"><tr><th>Day</th><th>Messages</th></tr></thead>
          <tbody>{daily.map((d) => <tr key={d.day}><th scope="row" className="py-1 font-normal">{dayText(d.day, long)}</th><td className="text-right text-ink">{d.count.toLocaleString()}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  );
}

function size(bytes: number) {
  const mb = bytes / 1024 ** 2;
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : mb < 0.1 ? "less than 0.1 MB" : `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
}
function Meter({ name, used, limit, of, risk }: { name: string; used: number; limit: number; of: string; risk: string }) {
  const share = Math.min(1, used / limit), high = share > 0.8;
  return (
    <div className="grid max-w-2xl gap-2.5">
      <p className="flex flex-wrap justify-between gap-x-6"><span>{name}</span><span className="text-soft">{size(used)} of {of}</span></p>
      <div role="meter" aria-label={`${name} space used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-valuetext={`${size(used)} of ${of}`} className="well h-3 rounded-full bg-press">
        <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.1, ease: flow }} className={cx("h-full min-w-2.5 origin-left rounded-full", high ? "bg-bad" : "lit glow")} style={{ width: `${share * 100}%` }} />
      </div>
      {high && <p className="flex gap-2 text-sm text-bad"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{Math.round(share * 100)}% used. {risk}</p>}
    </div>
  );
}
