import type { Metadata } from "next";
import { FeatureGrid, PageIntro, Prose } from "@/components/marketing/page-intro";
import { Container, SectionHeading } from "@/components/ui/layout";
import { Icon } from "@/components/ui/icons";

export const metadata: Metadata = { title: "Security" };

const PRIMITIVES = [
  { title: "ECDSA P-256 + SHA-256", body: "Issuer signatures via native Web Crypto, encoded as IEEE P1363 r‖s. Implemented and tested.", icon: <Icon.Lock className="size-6" /> },
  { title: "SHA-256 fingerprints", body: "FIPS 180-4 digests of documents and canonical credentials. Implemented and tested against official vectors.", icon: <Icon.Credential className="size-6" /> },
  { title: "RFC 8785 canonical JSON", body: "Deterministic bytes for signing and hashing. Implemented and tested against the RFC example.", icon: <Icon.Code className="size-6" /> },
  { title: "Non-extractable keys", body: "Private keys are generated so their material cannot be read out by script. Private keys are never included in backups or exports.", icon: <Icon.Device className="size-6" /> },
  { title: "Seven explicit states", body: "Verified, Invalid, Unknown, Expired, Revoked, Untrusted issuer and Indeterminate, resolved by a fixed precedence.", icon: <Icon.Verify className="size-6" /> },
  { title: "Bounded circuit evaluation", body: "Netlists are size- and depth-checked before simulation, following the TAP-02 draft's guidance.", icon: <Icon.Circuit className="size-6" /> },
];

const THREATS = [
  ["Altered credential", "Signed canonical bytes: any change is Invalid."],
  ["Look-alike issuer", "Trust is by key fingerprint, never by display name."],
  ["Directory poisoning", "Imported issuers start untrusted until you approve them."],
  ["Stale revocation data", "Missing status gives Indeterminate; the list's age is shown."],
  ["Malicious QR or file", "Size limits, schema validation, no navigation to payload hosts."],
  ["Script injection", "Content-Security-Policy pins every resource to this origin and blocks framing; no third-party scripts. Inline scripts are still allowed (a Next.js requirement), which is documented."],
];

export default function SecurityPage() {
  return (
    <>
      <PageIntro eyebrow="Security" title="Standard cryptography, honestly reported.">
        No invented algorithms, no hidden servers, and no green ticks that overstate what was checked.
      </PageIntro>
      <Container className="py-14">
        <FeatureGrid items={PRIMITIVES} />
      </Container>
      <section className="border-y border-border bg-surface-muted/40 py-14">
        <Container>
          <SectionHeading eyebrow="Threat model" title="What we defend against." />
          <dl className="mt-8 grid gap-4 md:grid-cols-2">
            {THREATS.map(([t, m]) => (
              <div key={t} className="rounded-xl border border-border bg-surface p-5">
                <dt className="font-semibold">{t}</dt>
                <dd className="mt-1 text-sm text-fg-muted">{m}</dd>
              </div>
            ))}
          </dl>
        </Container>
      </section>
      <Container className="py-14">
        <Prose>
          <h2>Known limitations</h2>
          <ul>
            <li>Code running on this origin can use stored signing keys while it runs, even though it cannot copy them.</li>
            <li>Revocation is only as current as the last status list you imported.</li>
            <li>Selective disclosure is linkable across verifiers.</li>
            <li>VERIDOCS is educational software and has not been independently audited.</li>
          </ul>
          <p>
            The full threat model, cryptography notes and research sources are kept in the project&apos;s{" "}
            <code>docs/</code> directory.
          </p>
        </Prose>
      </Container>
    </>
  );
}
