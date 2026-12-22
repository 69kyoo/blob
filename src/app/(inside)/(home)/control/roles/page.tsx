import type { Metadata } from "next";
import { gate } from "@/components/control/gate";
import { Roles } from "@/components/control/roles";

export const metadata: Metadata = { title: "Roles" };

export default async function Page() {
  await gate("roles");
  return <Roles />;
}
