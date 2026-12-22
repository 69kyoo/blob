import type { Metadata } from "next";
import { gate } from "@/components/control/gate";
import { Log } from "@/components/control/log";

export const metadata: Metadata = { title: "Audit log" };

export default async function Page() {
  await gate("log");
  return <Log />;
}
