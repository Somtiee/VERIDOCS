import type { Metadata } from "next";
import { BulkIssuer } from "@/components/local/bulk-issuer";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Bulk issuance" };

export default function BulkIssuePage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="Bulk issuance (CSV)"
        badge={<LiveBadge />}
        description="Issue many synthetic credentials from a CSV fixture. Each row is validated, signed independently, and stored in this browser."
      />
      <BulkIssuer />
    </div>
  );
}
