"use client";
import { useState } from "react";
import { Button, cx, Dialog, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { explain } from "@/lib/errors";
import type { Message, ReportCategory } from "@/lib/types";

const LABELS: Record<ReportCategory, string> = {
  harassment: "Harassment or threats", inappropriate: "Inappropriate content", spam: "Spam or scams", impersonation: "Pretending to be someone else", other: "Something else",
};
export type ReportTarget = { user: string; name: string; message?: Message };

export function ReportDialog({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  return <Dialog open={!!target} onClose={onClose} title={target?.message ? "Report message" : `Report ${target?.name ?? ""}`}>{target && <Form target={target} onClose={onClose} />}</Dialog>;
}
function Form({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const { toast } = useApp();
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    if (!category) return setError("Choose what is wrong.");
    setBusy(true);
    try {
      await api.report({ category, details: details.trim(), ...(target.message ? { message: target.message.id } : { user: target.user }) });
      toast("Report sent. A moderator will look at it.");
      onClose();
    } catch (e) { setError(explain(e)); setBusy(false); }
  };
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); if (!busy) void send(); }}>
      {target.message && <blockquote className="line-clamp-3 rounded-3xl bg-veil px-5 py-3 text-soft [overflow-wrap:anywhere]">{target.message.body}</blockquote>}
      <p className="text-soft">
        {target.message ? `A copy of this message is shared with moderators, along with your name. They can't see anything else in this conversation. ${target.name} isn't told.`
          : `Moderators see your name and what you write here, but none of your messages. To show them a message, report that message instead. ${target.name} isn't told.`}
      </p>
      <fieldset className="grid gap-1">
        <legend className="mb-1 px-5 text-sm text-soft">What is wrong?</legend>
        {(Object.keys(LABELS) as ReportCategory[]).map((key) => (
          <label key={key} className={cx("flex min-h-12 items-center gap-4 rounded-full px-5 transition-[background-color,box-shadow] duration-300 ease-flow has-focus-visible:outline-2 has-focus-visible:outline-accent", category === key ? "bg-press glow" : "hover:bg-veil")}>
            <input type="radio" name="category" className="sr-only" checked={category === key} onChange={() => { setCategory(key); setError(null); }} />
            <span aria-hidden className={cx("size-4 rounded-full transition-[scale] duration-300", category === key ? "lit" : "scale-75 bg-line")} />{LABELS[key]}
          </label>
        ))}
      </fieldset>
      <TextArea label="Details, optional" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
      {error && <p role="alert" className="px-5 text-sm text-bad">{error}</p>}
      <Button type="submit" className="w-full" busy={busy}>Send report</Button>
    </form>
  );
}
