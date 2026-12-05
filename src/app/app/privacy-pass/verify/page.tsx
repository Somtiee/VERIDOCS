import type { Metadata } from "next";
import { PrivacyPassVerifier } from "@/components/local/privacy-pass-verifier";
import { ButtonLink } from "@/components/ui/button";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Verify PrivacyPass" };

export default function VerifyPrivacyPassPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="Verify a PrivacyPass presentation"
        badge={<LiveBadge />}
        description="Check disclosed attributes against the issuer-signed commitment root, the issuer key in your trust registry, the validity window and current revocation evidence."
        actions={
          <ButtonLink href="/app/privacy-pass" variant="secondary">
            Create a presentation
          </ButtonLink>
        }
      />
      <PrivacyPassVerifier />
    </div>
  );
}
