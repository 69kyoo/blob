import type { Metadata } from "next";
import { gate } from "@/components/control/gate";
import { Activity } from "@/components/control/activity";

export const metadata: Metadata = { title: "Moderation activity" };

export default async function Page() {
  await gate("activity");
  return <Activity />;
}
