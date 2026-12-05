"use client";

import { useEffect, useRef, useState } from "react";
import { scenarioById, type ScenarioId } from "@/data/demo/scenarios";
import { Icon } from "@/components/ui/icons";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { Certificate } from "@/components/verification/certificate";
import { LAYER_COPY } from "@/components/verification/layer-list";
import { ephemeralPreviewKey, type PreviewKey, type PreviewResult, runLivePreview } from "@/services/live-preview";

const CHOICES: { id: ScenarioId; label: string }[] = [
  { id: "valid", label: "Valid" },
  { id: "modified", label: "Modified" },
  { id: "revoked", label: "Revoked" },
];

/** Hero product preview: synthetic certificate + verification computed live with an ephemeral in-memory key. */
export function HeroPreview() {
  const [id, setId] = useState<ScenarioId>("valid");
  const [run, setRun] = useState<(PreviewResult & { id: ScenarioId }) | null>(null);
  const [failed, setFailed] = useState(false);
  const keyRef = useRef<Promise<PreviewKey> | null>(null);
  const scenario = scenarioById(id);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        keyRef.current ??= ephemeralPreviewKey();
        const key = await keyRef.current;
        const s = scenarioById(id);
        const r = await runLivePreview(s.sealed, s.presented, key, { revoke: id === "revoked" });
        if (live) setRun({ ...r, id });
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [id]);

  const current = run?.id === id ? run : null;

  return (
    <div className="relative mx-auto w-full max-w-xl lg:max-w-none">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_15.5rem] sm:items-start">
        <Certificate credential={scenario.presented} changedFields={scenario.changedFields} compact className="sm:mt-8" />
        <div className="rounded-lg border border-border bg-surface-raised p-4 shadow-lg" data-testid="hero-preview" data-state={current?.state ?? ""}>
          <p className="label-caps">Verification · live</p>
          <div className="mt-3 min-h-9" aria-live="polite">
            {failed ? (
              <p className="text-sm text-fg-muted">This browser cannot run Web Crypto here.</p>
            ) : current ? (
              <div key={id} className="animate-pop">
                <VerificationStateBadge state={current.state} />
              </div>
            ) : (
              <span className="skeleton inline-block h-8 w-28 rounded-full" />
            )}
          </div>
          <ul className="mt-4 space-y-2">
            {(current?.results ?? []).map((r) => (
              <li key={r.layer} className="flex items-center gap-2 text-sm" title={current?.notes[r.layer]}>
                <span
                  className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full ${
                    r.outcome === "pass" ? "bg-brand-soft text-brand-text" : r.outcome === "fail" ? "bg-state-invalid/12 text-state-invalid" : "bg-surface-muted text-fg-muted"
                  }`}
                >
                  {r.outcome === "pass" ? <Icon.Check className="size-3.5" /> : r.outcome === "fail" ? <Icon.Close className="size-3.5" /> : <span className="text-[0.6rem]">—</span>}
                </span>
                <span className="flex-1">{LAYER_COPY[r.layer].name}</span>
                <span className="sr-only">{r.outcome}</span>
              </li>
            ))}
          </ul>
          <div role="radiogroup" aria-label="Example document" className="mt-4 grid grid-cols-3 gap-1 rounded-md bg-surface-muted p-1">
            {CHOICES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={id === c.id}
                onClick={() => setId(c.id)}
                className={`min-h-9 rounded text-xs font-semibold transition-colors ${id === c.id ? "bg-surface-raised text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-fg-muted sm:text-right">
        Computed live in your browser: a throwaway P-256 key signs the credential, then the signature and a signed revocation record are verified. Trust in that key is assumed for this preview only.
      </p>
    </div>
  );
}
