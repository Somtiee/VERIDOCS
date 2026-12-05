import type { Metadata } from "next";
import { PublicVerify } from "@/components/marketing/public-verify";
import { PageIntro } from "@/components/marketing/page-intro";
import { Container } from "@/components/ui/layout";

export const metadata: Metadata = { title: "Verify" };

export default function VerifyPage() {
  return (
    <>
      <PageIntro eyebrow="Public verifier" title="Verify on your own device.">
        Scan a QR code, fingerprint a file or verify a signed synthetic credential package. Nothing is uploaded: hashing happens in this browser tab with the Web Crypto API.
      </PageIntro>
      <Container className="space-y-6 py-12 sm:py-16">
        <p className="max-w-3xl text-sm text-fg-muted">
          Signed-package verification and QR scanning are real and run on this device. A QR reference resolves only in a browser that holds the credential package; elsewhere, upload the package. The “Teaching scenarios” tab is labelled as simulated.
        </p>
        <PublicVerify />
      </Container>
    </>
  );
}
