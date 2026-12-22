import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Onboarding } from "@/components/onboarding/onboarding";
import { getBootstrap } from "@/lib/server/bootstrap";

export const metadata: Metadata = { title: "Welcome" };

export default async function WelcomePage() {
  const b = await getBootstrap();
  if (b?.me.onboarded_at) redirect("/");
  return <Onboarding />;
}
