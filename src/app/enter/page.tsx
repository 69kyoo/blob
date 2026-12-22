import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getBootstrap } from "@/lib/server/bootstrap";
import { Door } from "./door";

export const metadata: Metadata = { title: "Enter" };

export default async function EnterPage({ searchParams }: { searchParams: Promise<{ invite?: string | string[] }> }) {
  // Signing in sets cookies, which makes Next.js render this page again inside the action's own response.
  // Redirecting there would cut off the farewell animation, so only real visits redirect.
  const signingIn = (await headers()).has("next-action");
  if (!signingIn && (await getBootstrap().catch(() => null))) redirect("/");
  const { invite } = await searchParams;
  return <Door invite={typeof invite === "string" ? invite.slice(0, 64) : ""} />;
}
