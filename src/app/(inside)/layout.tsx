import { redirect } from "next/navigation";
import { BlobStage } from "@/components/blob/stage";
import { Suspended } from "@/components/suspended";
import { Toasts } from "@/components/toasts";
import { AppProvider } from "@/lib/app";
import { getBootstrap } from "@/lib/server/bootstrap";

// Everything behind the door. The Blob is mounted here once and never unmounts between pages.
export default async function InsideLayout({ children }: { children: React.ReactNode }) {
  const initial = await getBootstrap();
  if (!initial) redirect("/enter");
  return (
    <AppProvider initial={initial}>
      <BlobStage>
        <Suspended>{children}</Suspended>
        <Toasts />
      </BlobStage>
    </AppProvider>
  );
}
