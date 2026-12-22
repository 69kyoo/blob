import type { Metadata } from "next";
import { gate } from "@/components/control/gate";
import { Reports } from "@/components/control/reports";

export const metadata: Metadata = { title: "Reports" };

export default async function Page() {
  await gate("reports");
  return <Reports />;
}
