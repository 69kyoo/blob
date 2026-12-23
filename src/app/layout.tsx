import type { Metadata, Viewport } from "next";
import { Google_Sans_Flex } from "next/font/google";
import { cookies } from "next/headers";
import { World } from "@/components/world/world";
import "./globals.css";

const flex = Google_Sans_Flex({ subsets: ["latin", "latin-ext"], axes: ["ROND", "wdth"], variable: "--font-flex", display: "swap", fallback: ["system-ui", "sans-serif"] });

export const metadata: Metadata = {
  title: { default: "Blob", template: "%s – Blob" },
  description: "A private place to talk. By invitation.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#d9c4ff" }, { media: "(prefers-color-scheme: dark)", color: "#0b0420" }],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const saved = (await cookies()).get("blob_theme")?.value;
  const theme = saved === "light" || saved === "dark" ? saved : "system";
  return (
    <html lang="en" data-theme={theme} className={flex.variable} suppressHydrationWarning>
      <body><World />{children}</body>
    </html>
  );
}
