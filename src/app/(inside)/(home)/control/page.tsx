import type { Metadata } from "next";
import { gate } from "@/components/control/gate";
import { Overview } from "@/components/control/overview";

export const metadata: Metadata = { title: "Control room" };

export default async function Page() {
  await gate("overview");
  return <Overview />;
}
