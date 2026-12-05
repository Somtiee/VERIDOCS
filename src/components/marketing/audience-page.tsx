import { ButtonLink } from "@/components/ui/button";
import { Container, SectionHeading } from "@/components/ui/layout";
import { PreviewBadge } from "@/components/ui/preview";
import { FeatureGrid, PageIntro } from "./page-intro";

export interface AudienceFeature {
  title: string;
  body: string;
  phase: string;
  icon: React.ReactNode;
}

/** Shared template for the three audience pages. Every feature carries its delivery phase. */
export function AudiencePage({
  eyebrow,
  title,
  intro,
  features,
  workflowTitle,
  workflow,
  cta,
}: {
  eyebrow: string;
  title: React.ReactNode;
  intro: string;
  features: AudienceFeature[];
  workflowTitle: string;
  workflow: string[];
  cta: { href: string; label: string };
}) {
  return (
    <>
      <PageIntro eyebrow={eyebrow} title={title}>
        {intro}
      </PageIntro>
      <Container className="py-14">
        <FeatureGrid
          items={features.map((f) => ({
            title: f.title,
            body: f.body,
            icon: f.icon,
            tag: f.phase.endsWith("✓") ? (
              <span className="rounded-full border border-brand/40 bg-brand-soft px-2 py-0.5 font-mono text-[0.68rem] font-medium uppercase tracking-wider text-brand-text">
                Available
              </span>
            ) : (
              <PreviewBadge phase={f.phase} label={f.phase} />
            ),
          }))}
        />
        <p className="mt-4 text-sm text-fg-muted">“Available” means the capability runs for real in this build, on synthetic data.</p>
      </Container>
      <section className="border-t border-border bg-surface-muted/40 py-14">
        <Container className="grid grid-cols-1 gap-10 lg:grid-cols-2">
          <SectionHeading eyebrow="Workflow" title={workflowTitle} />
          <ol className="space-y-3">
            {workflow.map((w, i) => (
              <li key={w} className="flex gap-4 rounded-xl border border-border bg-surface p-4">
                <span className="font-display text-2xl font-light text-gold-text">{String(i + 1).padStart(2, "0")}</span>
                <span className="pt-1">{w}</span>
              </li>
            ))}
          </ol>
        </Container>
      </section>
      <Container className="py-14 text-center">
        <ButtonLink href={cta.href} size="lg">
          {cta.label}
        </ButtonLink>
      </Container>
    </>
  );
}
