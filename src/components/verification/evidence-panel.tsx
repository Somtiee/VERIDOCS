"use client";

import { Icon } from "@/components/ui/icons";
import { STATE_PRESENTATION, VerificationStateBadge } from "@/components/verification-state-badge";
import type { Scenario } from "@/data/demo/scenarios";
import { LAYER_COPY } from "./layer-list";
import type { ScenarioRun } from "./use-scenario-verification";

const OUTCOME = {
  pass: { label: "Pass", cls: "text-state-verified", icon: <Icon.Check className="size-4" /> },
  fail: { label: "Fail", cls: "text-state-invalid", icon: <Icon.Close className="size-4" /> },
  unavailable: { label: "Unavailable", cls: "text-state-indeterminate", icon: <Icon.Clock className="size-4" /> },
  skipped: { label: "Not checked", cls: "text-fg-muted", icon: <span className="text-xs">—</span> },
} as const;

/** Verification outcome + expandable evidence rows. Simulated layers are tagged individually. */
export function EvidencePanel({
  scenario,
  run,
  onDownload,
  compact = false,
}: {
  scenario: Scenario;
  run: ScenarioRun;
  onDownload?: () => void;
  compact?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div aria-live="polite" aria-atomic="true" className="rounded-lg border border-border bg-surface-raised p-4 sm:p-5">
        {run.state ? (
          <div key={`${scenario.id}-${run.checkedAt}`} className="animate-pop">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <VerificationStateBadge state={run.state} size="lg" />
              <span className="label-caps">{run.simulatedLayers.length ? "4 of 6 layers simulated" : "All layers computed"}</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-fg-muted">{STATE_PRESENTATION[run.state].summary}</p>
          </div>
        ) : (
          <div role="status" className="flex items-center gap-3 text-sm text-fg-muted">
            <span className="skeleton h-7 w-28 rounded-full" />
            Checking…
          </div>
        )}
      </div>

      <ol className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-raised" aria-label="Verification evidence">
        {run.results.map((r) => {
          const o = OUTCOME[r.outcome];
          const simulated = run.simulatedLayers.includes(r.layer);
          return (
            <li key={r.layer}>
              <details className="group" open={!compact && r.outcome === "fail"}>
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-surface-muted/50">
                  <span className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-muted ${o.cls}`}>{o.icon}</span>
                  <span className="min-w-0 flex-1 text-sm font-medium">{LAYER_COPY[r.layer].name}</span>
                  {simulated ? (
                    <span className="rounded-sm border border-dashed border-gold px-1.5 text-[0.62rem] font-semibold uppercase tracking-wider text-gold-text" title="Simulated outcome">
                      <span className="sm:hidden">Sim</span>
                      <span className="hidden sm:inline">Simulated</span>
                    </span>
                  ) : (
                    <span className="rounded-sm bg-brand-soft px-1.5 text-[0.62rem] font-semibold uppercase tracking-wider text-brand-text">Live</span>
                  )}
                  <span className={`w-16 text-right text-xs sm:w-20 font-semibold uppercase tracking-wider ${o.cls}`}>{o.label}</span>
                  <Icon.ChevronRight className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-90" />
                </summary>
                <div className="space-y-1 px-4 pb-3 pl-13 text-sm text-fg-muted">
                  <p>{LAYER_COPY[r.layer].question}</p>
                  <p className="text-fg">{run.notes[r.layer] ?? "—"}</p>
                  <p className="digest text-fg-subtle">
                    code: {r.code}
                    {simulated ? " · simulated" : " · computed in this browser"}
                  </p>
                </div>
              </details>
            </li>
          );
        })}
      </ol>

      <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border text-sm sm:grid-cols-2">
          {(compact ? [] : [
            ["Issuer", scenario.issuerName],
            ["Issuer trust", scenario.issuerTrust],
            ["Signing key", scenario.keyLabel],
            ["Revocation status", scenario.statusNote],
          ]).map(([k, v]) => (
            <div key={k} className="bg-surface-raised p-3.5">
              <dt className="label-caps">{k}</dt>
              <dd className="mt-1">{v}</dd>
            </div>
          ))}
          <div className="bg-surface-raised p-3.5 sm:col-span-2">
            <dt className="label-caps">Fingerprints (RFC 8785 → SHA-256, live)</dt>
            <dd className="mt-1 space-y-1">
              <p className="digest" data-testid="sealed-digest">sealed&nbsp;&nbsp;&nbsp;&nbsp;{run.sealedDigest ?? "…"}</p>
              <p className={`digest ${run.sealedDigest && run.sealedDigest !== run.presentedDigest ? "text-state-invalid" : ""}`} data-testid="presented-digest">
                presented {run.presentedDigest ?? "…"}
              </p>
            </dd>
          </div>
        </dl>

      {onDownload ? (
        <button
          type="button"
          onClick={onDownload}
          disabled={!run.state}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-border-strong bg-surface px-4 text-sm font-medium transition-colors hover:bg-surface-muted disabled:opacity-50"
        >
          <Icon.Report className="size-4" /> Download demo report (JSON)
        </button>
      ) : null}
    </div>
  );
}
