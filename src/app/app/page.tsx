import type { Metadata } from "next";
import { LocalDashboard } from "@/components/local/dashboard";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <div className="space-y-8">
      <AppPageHeader
        title="Credential overview"
        badge={<LiveBadge />}
        description="Everything on this screen is computed from credentials, issuers and activity stored in this browser."
        actions={
          <>
            <ButtonLink href="/app/verify" variant="secondary">
              <Icon.Verify className="size-4" /> Verify
            </ButtonLink>
            <ButtonLink href="/app/issue">
              <Icon.Issue className="size-4" /> Issue credential
            </ButtonLink>
          </>
        }
      />
      <LocalDashboard />
    </div>
  );
}
