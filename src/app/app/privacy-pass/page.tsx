import type { Metadata } from "next";
import { PrivacyPassBuilder } from "@/components/local/privacy-pass-builder";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "PrivacyPass" };

export default function PrivacyPassPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="PrivacyPass"
        badge={<LiveBadge />}
        description="Disclose selected attributes of a signed synthetic credential. Each attribute is salted and committed in an issuer-signed Merkle tree; the verifier checks only what you reveal. Selective disclosure, not zero-knowledge."
        actions={
          <ButtonLink href="/app/privacy-pass/verify" variant="secondary">
            <Icon.Verify className="size-4" /> Verify a presentation
          </ButtonLink>
        }
      />
      <PrivacyPassBuilder />
    </div>
  );
}
