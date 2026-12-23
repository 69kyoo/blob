"use client";
import { useEffect, type ReactNode } from "react";
import { signOut } from "@/app/enter/actions";
import { Cell } from "@/components/blob/stage";
import { useApp } from "@/lib/app";
import { signedOut } from "@/lib/tabs";
import { full } from "@/lib/time";
import { Button, Words } from "./ui";

export function Suspended({ children }: { children: ReactNode }) {
  const { access, refreshAccess } = useApp();
  // Nothing is pushed to suspended accounts, so look now and then whether it was lifted or ran out.
  useEffect(() => {
    if (access.active) return;
    const look = () => { if (document.visibilityState === "visible") void refreshAccess().catch(() => {}); };
    const t = setInterval(look, 60_000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [access.active, refreshAccess]);
  if (access.active) return children;
  const s = access.restrictions.find((r) => r.type === "suspend");
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <Cell name="main" className="grid w-full max-w-xl content-center justify-items-center gap-6 px-8 text-center py-14 sm:px-14">
      <Words as="h1" text="Your account is suspended" className="wide text-4xl" />
      {s && <p className="text-lg text-soft">{s.reason}</p>}
      <p className="text-soft">{s?.expires_at ? `You can come back on ${full(s.expires_at)}.` : "There is no end date. Ask the person who invited you to speak to a moderator."}</p>
      <div><Button look="quiet" className="w-auto!" onClick={async () => { await signOut(); signedOut(); location.assign("/enter"); }}>Sign out</Button></div>
      </Cell>
    </main>
  );
}
