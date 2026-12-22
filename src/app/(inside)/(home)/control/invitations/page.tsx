import type { Metadata } from "next";
import { gate } from "@/components/control/gate";
import { Invitations } from "@/components/control/invitations";

export const metadata: Metadata = { title: "Invitations" };

export default async function Page() {
  await gate("invitations");
  return <Invitations />;
}
