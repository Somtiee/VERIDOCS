import type { Metadata } from "next";
import { IssueWizard } from "@/components/local/issue-wizard";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Issue credential" };

export default function IssuePage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="Issue a credential"
        badge={<LiveBadge />}
        description="Choose a template and a signing key. VERIDOCS renders a watermarked PDF, fingerprints it with SHA-256, signs the credential with ECDSA P-256 and stores it in this browser."
      />
      <IssueWizard />
    </div>
  );
}
