import type { Metadata } from "next";
import { ReportsPage as ReportsClient } from "@/components/local/reports-page";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="Verification reports"
        badge={<LiveBadge />}
        description="Each report is generated for one credential now. PDF and JSON reports include every layer, input fingerprints, timestamps and limitations."
      />
      <ReportsClient />
    </div>
  );
}
