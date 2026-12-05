import type { Metadata } from "next";
import { OrganizationsAdmin } from "@/components/local/organizations-admin";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Organisations" };

export default function OrganizationsPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader title="Organisations" badge={<LiveBadge />} description="Fictional institutions in this browser. Switch to scope credentials, issuers, policies, analytics, activity and reports to one organisation." />
      <OrganizationsAdmin />
    </div>
  );
}
