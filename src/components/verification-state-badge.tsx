import type { VerificationState } from "@/domain/verification/status";

/**
 * Every state is conveyed by icon + text + colour, never colour alone
 * (WCAG 2.2 SC 1.4.1). Copy is deliberately precise about what was checked.
 */
export const STATE_PRESENTATION: Record<
  VerificationState,
  { label: string; glyph: string; tone: string; summary: string }
> = {
  VERIFIED: {
    label: "Verified",
    glyph: "M5 12.5l4.5 4.5L19 7.5",
    tone: "text-state-verified",
    summary: "Signature valid, issuer trusted in your directory, in date, not known to be revoked.",
  },
  INVALID: {
    label: "Invalid",
    glyph: "M7 7l10 10M17 7L7 17",
    tone: "text-state-invalid",
    summary: "Malformed, altered, not yet valid, or the signature does not match.",
  },
  UNKNOWN: {
    label: "Unknown issuer",
    glyph: "M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01",
    tone: "text-state-unknown",
    summary: "The signing key is not in your trusted issuer directory.",
  },
  EXPIRED: {
    label: "Expired",
    glyph: "M12 7v5l3 2",
    tone: "text-state-expired",
    summary: "Authentic and trusted, but past its validUntil date.",
  },
  REVOKED: {
    label: "Revoked",
    glyph: "M6.5 17.5l11-11",
    tone: "text-state-revoked",
    summary: "Authentic and trusted, but the issuer has revoked it.",
  },
  UNTRUSTED_ISSUER: {
    label: "Untrusted issuer",
    glyph: "M12 7v6M12 16.5h.01",
    tone: "text-state-untrusted",
    summary: "The issuer is in your directory but is not trusted or is suspended.",
  },
  INDETERMINATE: {
    label: "Indeterminate",
    glyph: "M7.5 12h.01M12 12h.01M16.5 12h.01",
    tone: "text-state-indeterminate",
    summary: "One or more checks could not be completed.",
  },
};

export function StateGlyph({ state, className = "size-4" }: { state: VerificationState; className?: string }) {
  const p = STATE_PRESENTATION[state];
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="currentColor" opacity="0.14" />
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.5" />
      <path d={p.glyph} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function VerificationStateBadge({
  state,
  size = "md",
  simulated = false,
}: {
  state: VerificationState;
  size?: "sm" | "md" | "lg";
  /** Marks an assigned demo state that was not computed by the engine. */
  simulated?: boolean;
}) {
  const p = STATE_PRESENTATION[state];
  const sizes = {
    sm: "gap-1 px-2 py-0.5 text-xs",
    md: "gap-1.5 px-2.5 py-1 text-sm",
    lg: "gap-2 px-3.5 py-1.5 text-base",
  }[size];
  return (
    <span
      data-state={state}
      className={`inline-flex items-center whitespace-nowrap rounded-full border border-current/30 bg-surface font-semibold ${sizes} ${p.tone}`}
    >
      <StateGlyph state={state} className={size === "lg" ? "size-5" : "size-4"} />
      <span>{p.label}</span>
      {simulated ? (
        <span className="font-mono text-[0.65rem] font-normal uppercase tracking-wider" title="Simulated demo state">
          · demo
        </span>
      ) : null}
    </span>
  );
}
