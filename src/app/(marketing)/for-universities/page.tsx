import type { Metadata } from "next";
import { AudiencePage } from "@/components/marketing/audience-page";
import { Icon } from "@/components/ui/icons";

export const metadata: Metadata = { title: "For universities" };

export default function ForUniversitiesPage() {
  return (
    <AudiencePage
      eyebrow="For universities"
      title={<>Issue credentials that <span className="italic text-brand-text">prove</span> themselves.</>}
      intro="Sign degrees, diplomas and certificates with keys held on the registrar's device. Correct mistakes with versioned re-issues, and revoke with a signed status list."
      features={[
        { title: "Signed issuance", body: "Schema-validated credentials signed with ECDSA P-256 over RFC 8785 canonical JSON.", phase: "Phase 03 ✓", icon: <Icon.Issue className="size-6" /> },
        { title: "Document fingerprints", body: "Bind a transcript PDF to the credential by its SHA-256 fingerprint, computed locally.", phase: "Phase 03 ✓", icon: <Icon.Credential className="size-6" /> },
        { title: "Version history", body: "Re-issue a corrected credential as version n+1, linked to its predecessor.", phase: "Phase 05 ✓", icon: <Icon.Clock className="size-6" /> },
        { title: "Revocation lists", body: "Revoke with signed lifecycle records and publish issuer-signed status lists with freshness checks.", phase: "Phase 05 ✓", icon: <Icon.Verify className="size-6" /> },
        { title: "QR verification", body: "Print a QR whose payload lives in the URL fragment, never sent to a server.", phase: "Phase 05 ✓", icon: <Icon.Search className="size-6" /> },
        { title: "Organisation dashboard", body: "Track issuance and verification activity for your fictional institution.", phase: "Phase 08 ✓", icon: <Icon.Dashboard className="size-6" /> },
      ]}
      workflowTitle="A registrar's day."
      workflow={[
        "Generate a signing key on the registrar's device.",
        "Issue a synthetic degree and attach a transcript fingerprint.",
        "Hand the learner a credential file or QR code.",
        "Correct a typo by re-issuing version 2; version 1 is revoked.",
      ]}
      cta={{ href: "/app/issue", label: "Preview the issuance screen" }}
    />
  );
}
