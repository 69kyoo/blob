import type { Metadata } from "next";
import { gate } from "@/components/control/gate";
import { CommunityForm } from "@/components/control/settings";

export const metadata: Metadata = { title: "Community settings" };

export default async function Page() {
  await gate("settings");
  return <CommunityForm />;
}
