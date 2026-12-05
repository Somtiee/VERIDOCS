import type { Metadata } from "next";
import { AudiencePage } from "@/components/marketing/audience-page";
import { Icon } from "@/components/ui/icons";

export const metadata: Metadata = { title: "For employers" };

export default function ForEmployersPage() {
  return (
    <AudiencePage
      eyebrow="For employers"
      title={<>Verify candidates&apos; credentials with <span className="italic text-brand-text">evidence</span>.</>}
      intro="Decide which issuers you trust, check one credential or a whole batch, apply your hiring policy, and keep a report of exactly what was checked and when."
      features={[
        { title: "Trusted issuer directory", body: "Trust is your decision, recorded per key fingerprint. Imported issuers start untrusted.", phase: "Phase 04 ✓", icon: <Icon.Issuers className="size-6" /> },
        { title: "Bulk verification", body: "Verify many credential packages at once and get a state for each one.", phase: "Phase 08 ✓", icon: <Icon.Bulk className="size-6" /> },
        { title: "Hiring policies", body: "Build rules visually: trusted issuer, in date, degree level, field of study.", phase: "Phase 07 ✓", icon: <Icon.Policy className="size-6" /> },
        { title: "Evidence reports", body: "PDF and JSON reports with every layer result and input digest, recomputable by anyone.", phase: "Phase 08 ✓", icon: <Icon.Report className="size-6" /> },
        { title: "PrivacyPass acceptance", body: "Accept presentations that reveal only what your role needs, checked against an issuer-signed Merkle root.", phase: "Phase 06 ✓", icon: <Icon.Privacy className="size-6" /> },
        { title: "Honest states", body: "Seven explicit outcomes instead of a single ambiguous tick.", phase: "Phase 03 ✓", icon: <Icon.Verify className="size-6" /> },
      ]}
      workflowTitle="From application to decision."
      workflow={[
        "Add the fictional universities you accept to your trusted directory.",
        "Bulk-verify the credentials attached to applications.",
        "Run the academic-qualification policy against the verified results.",
        "Export an evidence report for your records.",
      ]}
      cta={{ href: "/app/bulk-verify", label: "Preview bulk verification" }}
    />
  );
}
