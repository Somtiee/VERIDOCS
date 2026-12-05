import type { Metadata } from "next";
import { IssuerAdmin } from "@/components/local/issuer-admin";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Issuers" };

export default function IssuersPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="Issuers and trust registry"
        badge={<LiveBadge />}
        description="Fictional organisations, their P-256 signing keys, and your explicit trust decisions. Display names never decide trust; key thumbprints do."
      />
      <IssuerAdmin />
    </div>
  );
}
