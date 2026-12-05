import type { Metadata } from "next";
import { RealActivity } from "@/components/local/real-activity";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Activity" };

export default function ActivityPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="Activity"
        badge={<LiveBadge />}
        description="Issuance, verification and trust changes recorded in this browser."
      />
      <RealActivity />
    </div>
  );
}
