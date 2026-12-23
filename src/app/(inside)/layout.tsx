import { redirect } from "next/navigation";
import { Suspended } from "@/components/suspended";
import { Toasts } from "@/components/toasts";
import { AppProvider } from "@/lib/app";
import { getBootstrap } from "@/lib/server/bootstrap";

// Everything behind the door.
export default async function InsideLayout({ children }: { children: React.ReactNode }) {
  const initial = await getBootstrap();
  if (!initial) redirect("/enter");
  return (
    <AppProvider initial={initial}>
      <Suspended>{children}</Suspended>
      <Toasts />
    </AppProvider>
  );
}
