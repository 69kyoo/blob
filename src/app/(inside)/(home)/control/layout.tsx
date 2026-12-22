import type { Metadata } from "next";
import { gate } from "@/components/control/gate";
import { Shell } from "@/components/control/shell";

export const metadata: Metadata = { title: { default: "Control room", template: "%s – Blob" } };

// Layouts are kept between pages, so every page checks its own permission as well.
export default async function ControlLayout({ children }: { children: React.ReactNode }) {
  await gate();
  return <Shell>{children}</Shell>;
}
