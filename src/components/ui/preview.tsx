/**
 * Mock/preview labelling. Every feature that is not yet backed by its real
 * implementation MUST render <PreviewBadge> or <PreviewNotice> (CLAUDE.md).
 * The phase values reference docs/BUILD_ROADMAP.md.
 */
import { Icon } from "./icons";

export function PreviewBadge({ phase, label = "Preview" }: { phase?: string; label?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-dashed border-gold bg-gold-soft px-2 py-0.5 font-mono text-[0.68rem] font-medium uppercase tracking-wider text-gold-text"
      title={phase ? `Simulated preview — real implementation in ${phase}` : "Simulated preview"}
    >
      <span aria-hidden="true">◇</span>
      {label}
      {phase ? <span className="sr-only">, real implementation in {phase}</span> : null}
    </span>
  );
}

export function PreviewNotice({ phase, children }: { phase: string; children: React.ReactNode }) {
  return (
    <div
      role="note"
      data-preview-notice
      className="flex items-start gap-3 rounded-xl border border-dashed border-gold bg-gold-soft/60 px-4 py-3 text-sm text-fg"
    >
      <Icon.Info className="mt-0.5 size-4 shrink-0 text-gold-text" />
      <p>
        <strong className="font-semibold">Simulated preview.</strong> {children}{" "}
        <span className="text-fg-muted">Real implementation: {phase}.</span>
      </p>
    </div>
  );
}

export function LiveBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-brand/40 bg-brand-soft px-2 py-0.5 font-mono text-[0.68rem] font-medium uppercase tracking-wider text-brand-text">
      <span aria-hidden="true">●</span> Live · computed on this device
    </span>
  );
}
