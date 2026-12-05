import type { Metadata } from "next";
import { GuidedDemo } from "@/components/marketing/guided-demo";
import { PageIntro } from "@/components/marketing/page-intro";
import { Container } from "@/components/ui/layout";

export const metadata: Metadata = { title: "Guided demo" };

export default function DemoPage() {
  return (
    <>
      <PageIntro eyebrow="Guided demo" title="A credential's whole life, computed live.">
        Create an institution, issue and verify a credential, catch tampering, disclose selectively, answer a verifier challenge, evaluate a policy circuit, revoke, and export the evidence — with the real engines, on your device.
      </PageIntro>
      <Container className="space-y-6 py-12 sm:py-16">
        <GuidedDemo />
      </Container>
    </>
  );
}
