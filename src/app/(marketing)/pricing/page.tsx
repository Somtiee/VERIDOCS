import type { Metadata } from "next";
import { PageIntro } from "@/components/marketing/page-intro";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/layout";
import { Icon } from "@/components/ui/icons";

export const metadata: Metadata = { title: "Pricing" };

const INCLUDED = [
  "Every module, when it ships",
  "Unlimited synthetic credentials",
  "Runs offline on your own device",
  "No account, card or trial",
  "No paid APIs or third-party services",
  "Documentation and threat model",
];

const FAQ = [
  ["Why is it free?", "VERIDOCS is an educational project built with zero spending. There is nothing to sell and no paid tier."],
  ["Is there a hosted plan for institutions?", "No. VERIDOCS is not a production credentialing service and should not be used for real credentials."],
  ["Where is my data stored?", "In your browser only. You can export or erase it at any time from Settings."],
  ["Can I use real documents?", "No. Use the synthetic data provided. VERIDOCS never asks for real identity documents."],
];

export default function PricingPage() {
  return (
    <>
      <PageIntro eyebrow="Pricing" title="Free. Entirely.">
        No tiers, no trials, no cards. VERIDOCS is an educational project, so there is nothing to buy.
      </PageIntro>
      <Container className="grid grid-cols-1 gap-10 py-14 lg:grid-cols-[1fr_1.2fr]">
        <div className="rounded-xl border-2 border-brand bg-surface p-8 shadow-card">
          <p className="eyebrow">Education</p>
          <p className="mt-4 font-display text-6xl font-semibold">
            Free<span className="text-xl font-normal text-fg-muted"> · no paid tiers</span>
          </p>
          <ul className="mt-8 space-y-3">
            {INCLUDED.map((i) => (
              <li key={i} className="flex items-start gap-3">
                <Icon.Check className="mt-0.5 size-5 shrink-0 text-brand-text" />
                <span>{i}</span>
              </li>
            ))}
          </ul>
          <ButtonLink href="/app" size="lg" className="mt-8 w-full">
            Open the app
          </ButtonLink>
        </div>
        <div>
          <h2 className="font-display text-2xl font-semibold">Questions</h2>
          <div className="mt-6 divide-y divide-border border-y border-border">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {q}
                  <Icon.ChevronRight className="size-5 shrink-0 transition-transform group-open:rotate-90" />
                </summary>
                <p className="mt-2 text-fg-muted">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </Container>
    </>
  );
}
