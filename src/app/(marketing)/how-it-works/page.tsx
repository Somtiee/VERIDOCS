import type { Metadata } from "next";
import { Lifecycle } from "@/components/marketing/lifecycle";
import { PageIntro } from "@/components/marketing/page-intro";
import { LayerList } from "@/components/verification/layer-list";
import { Container, SectionHeading } from "@/components/ui/layout";
import { CHECK_LAYERS } from "@/domain/verification/status";

export const metadata: Metadata = { title: "How it works" };

const DISTINCTIONS = [
  ["Document integrity", "The bytes match a SHA-256 fingerprint.", "Who made them, or whether they are true."],
  ["Issuer authenticity", "A signature verifies under a specific public key.", "That the key belongs to a real institution."],
  ["Issuer trust", "You chose to trust that key in your directory.", "That your trust is warranted."],
  ["Credential validity", "It is in date and not revoked per the list you hold.", "That the list is current right now."],
  ["Policy compliance", "The claims satisfy your rules.", "Anything about authenticity: it is reported separately."],
];

export default function HowItWorksPage() {
  return (
    <>
      <PageIntro eyebrow="How it works" title="Five separate questions, never one vague answer.">
        Most verification tools collapse everything into a single tick. VERIDOCS keeps each question apart, so you
        always know what was proven and what was assumed.
      </PageIntro>
      <Container className="py-16">
        <SectionHeading eyebrow="Lifecycle" title="Issue, hold, share, verify, renew." />
        <div className="mt-10">
          <Lifecycle />
        </div>
      </Container>
      <section className="border-y border-border bg-surface-muted/40 py-16">
        <Container>
          <SectionHeading eyebrow="What a pass proves" title="And what it does not." />
          <div className="mt-10 relative overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only">What each kind of check proves and does not prove</caption>
              <thead className="border-b border-border">
                <tr>
                  <th scope="col" className="px-5 py-3 label-caps">Check</th>
                  <th scope="col" className="px-5 py-3 label-caps">Proves</th>
                  <th scope="col" className="px-5 py-3 label-caps">Does not prove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {DISTINCTIONS.map(([a, b, c]) => (
                  <tr key={a}>
                    <th scope="row" className="px-5 py-4 font-semibold">{a}</th>
                    <td className="px-5 py-4">{b}</td>
                    <td className="px-5 py-4 text-fg-muted">{c}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Container>
      </section>
      <Container className="grid grid-cols-1 gap-10 py-16 lg:grid-cols-2">
        <SectionHeading eyebrow="Verification layers" title="Six checks, in a fixed order.">
          A forged credential is always reported as Invalid, even if it claims to be revoked or expired, because
          status only means something once the signature and issuer are established.
        </SectionHeading>
        <LayerList results={CHECK_LAYERS.map((layer) => ({ layer, outcome: "skipped" as const, code: "DOC" }))} />
      </Container>
    </>
  );
}
