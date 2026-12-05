"use client";

import { formatDate } from "@/components/ui/layout";
import { Icon } from "@/components/ui/icons";
import { LiveBadge } from "@/components/ui/preview";
import { STATE_PRESENTATION, VerificationStateBadge } from "@/components/verification-state-badge";
import { LAYER_COPY } from "@/components/verification/layer-list";
import type { VerificationReport } from "@/services/verify";
import { ReportActions } from "./report-actions";
import { PolicyCheckPanel } from "@/components/policy/policy-check-panel";
import { evidenceFromVerification } from "@/services/policies";

const OUTCOME = {
  pass: { label: "Pass", cls: "text-state-verified", icon: <Icon.Check className="size-4" /> },
  fail: { label: "Fail", cls: "text-state-invalid", icon: <Icon.Close className="size-4" /> },
  unavailable: { label: "Unavailable", cls: "text-state-indeterminate", icon: <Icon.Clock className="size-4" /> },
  skipped: { label: "Not checked", cls: "text-fg-muted", icon: <span className="text-xs">—</span> },
} as const;

const TRUST = { trusted: "Trusted in your registry", untrusted: "In directory, not trusted", suspended: "Suspended in your registry", unknown: "Not in your directory" } as const;

/**
 * Displays a REAL verification report. Every layer here was computed in this
 * browser; no value is simulated.
 *
 * `pkgText` and `documentBytes` enable fingerprinted PDF and JSON report
 * downloads. `timeline` adds a credential timeline (issued → revoked/renewed
 * → verified) under the result.
 */
export function ReportPanel({
  report,
  pkgText,
  documentBytes,
  timeline,
  label,
}: {
  report: VerificationReport;
  pkgText?: string;
  documentBytes?: Uint8Array;
  timeline?: { at: string; event: string; detail?: string }[];
  label?: string;
}) {
  const c = report.credential;
  return (
    <div className="flex flex-col gap-4" data-testid="verification-report" data-state={report.state}>
      <div aria-live="polite" aria-atomic="true" className="rounded-lg border border-border bg-surface-raised p-4 sm:p-5">
        <div key={report.checkedAt} className="animate-pop">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <VerificationStateBadge state={report.state} size="lg" />
            <LiveBadge />
          </div>
          <p className="mt-3 text-sm leading-relaxed text-fg-muted">{STATE_PRESENTATION[report.state].summary}</p>
          {c ? (
            <p className="mt-2 text-sm">
              <span className="font-medium">{c.credentialSubject.achievement.title}</span> · {c.credentialSubject.name} · v{c.version}
            </p>
          ) : null}
          <p className="mt-2 digest text-fg-subtle">Checked at {report.checkedAt}</p>
        </div>
      </div>

      <section aria-labelledby="checks-title">
        <h3 id="checks-title" className="sr-only">Independent evidence checks</h3>
        <ol className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-raised" aria-label="Verification evidence">
          {report.results.map((r) => {
            const o = OUTCOME[r.outcome];
            return (
              <li key={r.layer}>
                <details className="group" open={r.outcome === "fail"}>
                  <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-surface-muted/50">
                    <span className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-muted ${o.cls}`}>{o.icon}</span>
                    <span className="min-w-0 flex-1 text-sm font-medium">{LAYER_COPY[r.layer].name}</span>
                    <span className={`text-right text-xs font-semibold uppercase tracking-wider ${o.cls}`}>{o.label}</span>
                    <Icon.ChevronRight className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-90" />
                  </summary>
                  <div className="space-y-1 px-4 pb-3 text-sm text-fg-muted sm:pl-13">
                    <p className="text-fg">{report.notes[r.layer] ?? "—"}</p>
                    <p className="digest text-fg-subtle">code: {r.code} · computed in this browser</p>
                  </div>
                </details>
              </li>
            );
          })}
        </ol>
      </section>

      {report.issuer ? (
        <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border text-sm sm:grid-cols-2">
          {[
            ["Issuer", report.issuer.name],
            ["Issuer trust", TRUST[report.issuer.trust]],
            ["Key source", report.issuer.keySource === "directory" ? "Your directory" : report.issuer.keySource === "package" ? "Supplied by the package (not trusted by itself)" : "Not available"],
            ["Lifecycle", report.lifecycle.revocation ? `Revoked ${report.lifecycle.revocation.createdAt.slice(0, 10)}` : report.lifecycle.renewal ? "Superseded by a newer version" : "No revocation known"],
          ].map(([k, v]) => (
            <div key={k} className="bg-surface-raised p-3.5">
              <dt className="label-caps">{k}</dt>
              <dd className="mt-1">{v}</dd>
            </div>
          ))}
          <div className="bg-surface-raised p-3.5 sm:col-span-2">
            <dt className="label-caps">Key thumbprint (RFC 7638)</dt>
            <dd className="mt-1 digest">{report.issuer.thumbprint}</dd>
          </div>
          {c?.documentFingerprint ? (
            <div className="bg-surface-raised p-3.5 sm:col-span-2">
              <dt className="label-caps">Document fingerprint (SHA-256)</dt>
              <dd className="mt-1 space-y-1">
                <p className="digest">signed&nbsp;&nbsp;&nbsp;{c.documentFingerprint.digestHex}</p>
                <p className={`digest ${report.documentDigest && report.documentDigest !== c.documentFingerprint.digestHex ? "text-state-invalid" : ""}`}>
                  supplied {report.documentDigest ?? "— no PDF supplied"}
                </p>
                {report.documentDigest && report.documentDigest !== c.documentFingerprint.digestHex ? (
                  <p className="mt-1 text-xs text-state-invalid">The supplied PDF bytes differ from the signed document. This establishes that the bytes differ; it does not establish why they differ.</p>
                ) : null}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {timeline && timeline.length > 0 ? (
        <section aria-labelledby="timeline-title" className="rounded-lg border border-border bg-surface-raised p-4 sm:p-5">
          <h3 id="timeline-title" className="font-medium">Credential timeline</h3>
          <ol className="mt-3 border-l border-border pl-5">
            {timeline.map((t) => (
              <li key={t.at + t.event} className="relative pb-3 last:pb-0">
                <span aria-hidden="true" className="absolute -left-[1.4rem] top-1.5 size-2.5 rounded-full border-2 border-surface bg-brand" />
                <p className="text-sm">
                  <span className="font-medium">{t.event}</span>
                  {t.detail ? <span className="text-fg-muted"> — {t.detail}</span> : null}
                </p>
                <p className="digest text-fg-subtle">{formatDate(t.at)} · {t.at.slice(11, 16)} UTC</p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <ReportActions report={report} pkgText={pkgText} documentBytes={documentBytes} label={label} />

      <PolicyCheckPanel key={report.checkedAt} evidence={evidenceFromVerification(report)} label={label ?? c?.credentialSubject.achievement.title ?? "credential"} credentialId={c?.id} />
    </div>
  );
}
