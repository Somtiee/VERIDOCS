import { SD_LIMITATIONS } from "@/domain/privacy/disclosure";
import { Icon } from "@/components/ui/icons";

/** Honest limits of salted-Merkle selective disclosure, shown on both holder and verifier screens. */
export function PrivacyLimitations({ title = "What PrivacyPass does not do" }: { title?: string }) {
  return (
    <section aria-labelledby="pp-limits-title" className="rounded-lg border border-border bg-surface-raised p-4 sm:p-5">
      <h2 id="pp-limits-title" className="flex items-center gap-2 font-medium">
        <Icon.Info className="size-4 shrink-0 text-brand-text" /> {title}
      </h2>
      <ul className="mt-3 space-y-2 text-sm text-fg-muted">
        {SD_LIMITATIONS.map((l) => (
          <li key={l} className="flex gap-2">
            <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-fg-subtle" />
            <span>{l}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StepHeading({ n, id, children }: { n: number; id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-3 font-display text-lg font-medium">
      <span aria-hidden="true" className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-semibold text-brand-fg">
        {n}
      </span>
      <span>
        <span className="sr-only">Step {n}: </span>
        {children}
      </span>
    </h2>
  );
}
