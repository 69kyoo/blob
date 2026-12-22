import type { Metadata } from "next";
import { gate } from "@/components/control/gate";
import { Members } from "@/components/control/members";

export const metadata: Metadata = { title: "Members" };

export default async function Page() {
  await gate("members");
  return <Members />;
}
