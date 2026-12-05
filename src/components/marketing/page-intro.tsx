import { Container } from "@/components/ui/layout";

/** Editorial page header for marketing subpages. */
export function PageIntro({
  eyebrow,
  title,
  children,
  aside,
}: {
  eyebrow: string;
  title: React.ReactNode;
  children?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="relative overflow-hidden border-b border-border">
      <div aria-hidden="true" className="ledger pointer-events-none absolute inset-0 opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <Container className={`relative py-14 sm:py-20 ${aside ? "grid items-center gap-10 lg:grid-cols-[1.3fr_1fr]" : ""}`}>
        <div className="max-w-3xl animate-rise">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="mt-4 display-xl">{title}</h1>
          {children ? <div className="mt-5 text-lg leading-relaxed text-fg-muted sm:text-xl">{children}</div> : null}
        </div>
        {aside}
      </Container>
    </section>
  );
}

export function FeatureGrid({
  items,
}: {
  items: { title: string; body: React.ReactNode; tag?: React.ReactNode; icon?: React.ReactNode }[];
}) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((i) => (
        <li key={i.title} className="rounded-lg border border-border bg-surface p-6">
          <div className="flex items-start justify-between gap-3">
            {i.icon ? <span className="text-brand-text">{i.icon}</span> : <span />}
            {i.tag}
          </div>
          <h3 className="mt-4 font-display text-xl font-semibold">{i.title}</h3>
          <div className="mt-2 text-sm leading-relaxed text-fg-muted">{i.body}</div>
        </li>
      ))}
    </ul>
  );
}

export function Prose({ children }: { children: React.ReactNode }) {
  return (
    <div className="max-w-3xl space-y-5 text-[1.05rem] leading-relaxed text-fg-muted [&_h2]:mt-12 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:text-fg [&_h3]:mt-8 [&_h3]:font-semibold [&_h3]:text-fg [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-fg [&_code]:rounded [&_code]:bg-surface-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_code]:text-fg">
      {children}
    </div>
  );
}
