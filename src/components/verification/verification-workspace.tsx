"use client";

import { useMemo, useState } from "react";
import { SCENARIOS, type Scenario, type ScenarioId } from "@/data/demo/scenarios";
import { sampleCredential, SAMPLE_DEFAULTS } from "@/data/demo/sample-credential";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { Certificate } from "./certificate";
import { EvidencePanel } from "./evidence-panel";
import { buildDemoReport, downloadJson, useScenarioVerification } from "./use-scenario-verification";

/**
 * Split-screen verification workspace. Desktop: document left, evidence right.
 * Mobile: outcome first, document collapsible with a full-screen viewer,
 * sticky "Run verification" action.
 */
export function VerificationWorkspace({
  mode = "app",
  allowEdit = false,
  initial = "valid",
}: {
  mode?: "app" | "landing";
  allowEdit?: boolean;
  initial?: ScenarioId;
}) {
  const [id, setId] = useState<ScenarioId>(initial);
  const [grade, setGrade] = useState<string>(SAMPLE_DEFAULTS.grade);
  const [runKey, setRunKey] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const toast = useToast();

  const scenario: Scenario = useMemo(() => {
    const s = SCENARIOS.find((x) => x.id === id)!;
    if (!allowEdit || id !== "valid" || grade === SAMPLE_DEFAULTS.grade) return s;
    // "Tamper yourself": the presented document differs from what was sealed.
    return {
      ...s,
      presented: sampleCredential({ ...SAMPLE_DEFAULTS, grade }),
      changedFields: ["credentialSubject.achievement.grade"],
      simulated: SCENARIOS.find((x) => x.id === "modified")!.simulated,
    };
  }, [id, grade, allowEdit]);
  const run = useScenarioVerification(scenario, runKey);

  function download() {
    downloadJson(`veridocs-demo-report-${scenario.id}.json`, buildDemoReport(scenario, run));
    toast("Demo report downloaded (marked as simulated)");
  }

  const docControls = (
    <div className="flex items-center gap-1" role="toolbar" aria-label="Document controls">
      <button type="button" onClick={() => setZoom((z) => Math.max(0.8, +(z - 0.1).toFixed(1)))} aria-label="Zoom out" className="inline-flex size-11 items-center justify-center rounded-md hover:bg-surface-muted">
        <span aria-hidden="true" className="text-lg leading-none">−</span>
      </button>
      <span className="w-12 text-center text-xs tabular-nums text-fg-muted" aria-live="polite">
        {Math.round(zoom * 100)}%
      </span>
      <button type="button" onClick={() => setZoom((z) => Math.min(1.3, +(z + 0.1).toFixed(1)))} aria-label="Zoom in" className="inline-flex size-11 items-center justify-center rounded-md hover:bg-surface-muted">
        <span aria-hidden="true" className="text-lg leading-none">+</span>
      </button>
      <button type="button" onClick={() => setShowJson((v) => !v)} aria-pressed={showJson} className="inline-flex min-h-11 items-center rounded-md px-2.5 text-xs font-medium hover:bg-surface-muted">
        {showJson ? "Document" : "JSON"}
      </button>
      <button type="button" onClick={() => setFullscreen(true)} aria-label="Open document full screen" className="inline-flex size-11 items-center justify-center rounded-md hover:bg-surface-muted">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" strokeLinecap="round" /></svg>
      </button>
    </div>
  );

  const documentView = showJson ? (
    <pre tabIndex={0} role="region" aria-label="Presented credential JSON" className="max-h-[28rem] overflow-auto rounded-lg bg-band p-4 digest text-band-fg">
      {JSON.stringify(scenario.presented, null, 2)}
    </pre>
  ) : (
    <div className="overflow-hidden">
      <div style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }} className="transition-transform duration-200">
        <Certificate credential={scenario.presented} changedFields={scenario.changedFields} compact={mode === "landing"} />
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Synthetic document package" className="scrollbar-none -mx-1 flex gap-2 relative overflow-x-auto px-1 pb-1">
        {SCENARIOS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={id === s.id}
            onClick={() => setId(s.id)}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border px-3.5 text-sm font-medium transition-colors ${
              id === s.id ? "border-brand bg-brand-soft text-fg" : "border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg"
            }`}
          >
            {s.short}
          </button>
        ))}
      </div>
      <p className="text-sm text-fg-muted">{scenario.summary}</p>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        {/* Results first on mobile */}
        <div className="order-1 lg:order-2">
          <EvidencePanel scenario={scenario} run={run} onDownload={download} compact={mode === "landing"} />
        </div>

        <section aria-label="Document preview" className="order-2 lg:order-1">
          <details className="group rounded-lg border border-border bg-surface lg:hidden" open={mode === "landing"}>
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium">
              Document preview
              <Icon.ChevronRight className="size-4 transition-transform group-open:rotate-90" />
            </summary>
            <div className="border-t border-border p-3">
              <div className="mb-2 flex justify-end">{docControls}</div>
              {documentView}
            </div>
          </details>
          <div className="hidden rounded-lg border border-border bg-surface-muted/50 p-4 lg:block">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="label-caps">Presented document</p>
              {docControls}
            </div>
            {documentView}
          </div>

          {allowEdit && id === "valid" ? (
            <div className="mt-4 rounded-lg border border-dashed border-border-strong bg-surface p-4">
              <label htmlFor="tamper-grade" className="text-sm font-medium">
                Tamper with the presented copy: grade
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="tamper-grade"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                  className="h-11 min-w-0 flex-1 rounded-md border border-border-strong bg-surface-raised px-3 text-sm"
                />
                <button
                  type="button"
                  disabled={grade === SAMPLE_DEFAULTS.grade}
                  onClick={() => setGrade(SAMPLE_DEFAULTS.grade)}
                  className="min-h-11 rounded-md border border-border-strong px-3 text-sm font-medium hover:bg-surface-muted disabled:opacity-50"
                >
                  Reset
                </button>
              </div>
              <p className="mt-2 text-xs text-fg-muted">The fingerprint comparison is computed live; one changed character breaks it.</p>
            </div>
          ) : null}
        </section>
      </div>

      {mode === "app" ? (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex justify-end lg:static">
          <button
            type="button"
            onClick={() => {
              setRunKey((k) => k + 1);
              toast("Verification re-run", "info");
            }}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-brand px-5 font-medium text-brand-fg shadow-md transition-colors hover:bg-brand-hover sm:w-auto"
          >
            <Icon.Verify className="size-5" /> Run verification
          </button>
        </div>
      ) : null}

      <Dialog open={fullscreen} onClose={() => setFullscreen(false)} title="Presented document" variant="fullscreen" bodyClassName="bg-surface-muted/50">
        <div className="mx-auto max-w-2xl">
          <Certificate credential={scenario.presented} changedFields={scenario.changedFields} />
        </div>
      </Dialog>
    </div>
  );
}
