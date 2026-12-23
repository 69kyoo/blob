"use client";
import { memo, type ReactNode } from "react";
import { useProfile } from "@/components/profile/stage";
import { cx } from "@/components/ui";
import { useApp } from "@/lib/app";
import { format, type Node } from "@/lib/chat/format";

/** What someone wrote, with links, marks, code and the names of people who are here. */
export const Text = memo(function Text({ body, people }: { body: string; people: ReadonlyMap<string, string> }) {
  return <Nodes of={format(body, people)} />;
});
function Nodes({ of }: { of: Node[] }) {
  return of.map((n, i): ReactNode => {
    if (typeof n === "string") return n;
    switch (n.kind) {
      case "link": return <a key={i} href={n.href} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-current/40 underline-offset-2 hover:decoration-current">{n.text}</a>;
      case "bold": return <strong key={i} className="font-bold"><Nodes of={n.children} /></strong>;
      case "italic": return <em key={i}><Nodes of={n.children} /></em>;
      case "strike": return <s key={i} className="opacity-75"><Nodes of={n.children} /></s>;
      case "mention": return <Mention key={i} id={n.id} text={n.text} />;
      case "code": return n.block
        ? <code key={i} className="my-1 block max-w-full overflow-x-auto whitespace-pre rounded-2xl bg-current/10 px-3.5 py-2.5 font-mono text-[0.86em] [overflow-wrap:normal]">{n.text}</code>
        : <code key={i} className="rounded-lg bg-current/10 px-1.5 py-0.5 font-mono text-[0.9em]">{n.text}</code>;
    }
  });
}
function Mention({ id, text }: { id: string; text: string }) {
  const { me } = useApp();
  const open = useProfile();
  return <button type="button" onClick={() => open(id)} className={cx("rounded-lg px-1 font-semibold transition-[background-color] hover:bg-current/20", id === me.id ? "bg-current/20" : "bg-current/10")}>{text}</button>;
}
