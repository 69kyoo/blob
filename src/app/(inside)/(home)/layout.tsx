import { redirect } from "next/navigation";
import { ProfileStage } from "@/components/profile/stage";
import { AutoTour } from "@/components/tour/tour";
import { Warnings } from "@/components/warnings";
import { AlertsHere } from "@/lib/alerts";
import { RealtimeProvider } from "@/lib/realtime";
import { getBootstrap } from "@/lib/server/bootstrap";

export default async function HomeLayout({ children }: { children: React.ReactNode }) {
  const b = await getBootstrap();
  // Someone who may not edit their profile could never finish the welcome, so they skip it.
  if (b?.access.active && !b.me.onboarded_at && b.access.permissions.includes("profile.edit")) redirect("/welcome");
  return (
    <RealtimeProvider>
      <ProfileStage>{children}</ProfileStage>
      <AutoTour />
      <Warnings />
      <AlertsHere />
    </RealtimeProvider>
  );
}
