import type { Metadata } from "next";
import { BatchVerifier } from "@/components/local/batch-verifier";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Batch verification" };

export default function BulkVerifyPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="Batch verification"
        badge={<LiveBadge />}
        description="Verify many credential ids, QR references or JSON documents in one go. Every check runs in this browser."
      />
      <BatchVerifier />
    </div>
  );
}
