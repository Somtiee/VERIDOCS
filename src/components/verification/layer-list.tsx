import type { CheckLayer, LayerResult } from "@/domain/verification/status";
import { Icon } from "@/components/ui/icons";

export const LAYER_COPY: Record<CheckLayer, { name: string; question: string }> = {
  structure: { name: "Structure", question: "Is it a well-formed veridocs-vc/1 credential?" },
  integrity: { name: "Integrity", question: "Are the bytes unchanged since they were fingerprinted?" },
  authenticity: { name: "Authenticity", question: "Does the issuer signature verify?" },
  trust: { name: "Issuer trust", question: "Is the signing key trusted in your directory?" },
  status: { name: "Revocation status", question: "Is it revoked per the latest status list?" },
  validity: { name: "Validity window", question: "Is today within validFrom … validUntil?" },
};

const OUTCOME = {
  pass: { label: "Pass", cls: "text-state-verified", icon: <Icon.Check className="size-4" /> },
  fail: { label: "Fail", cls: "text-state-invalid", icon: <Icon.Close className="size-4" /> },
  unavailable: { label: "Unavailable", cls: "text-state-indeterminate", icon: <Icon.Clock className="size-4" /> },
  skipped: { label: "Not checked", cls: "text-fg-muted", icon: <span className="text-xs">—</span> },
} as const;

/** One row per verification layer, outcome shown as icon + text. */
export function LayerList({ results, notes }: { results: LayerResult[]; notes?: Partial<Record<CheckLayer, string>> }) {
  return (
    <ol className="divide-y divide-border rounded-xl border border-border bg-surface">
      {results.map((r) => {
        const o = OUTCOME[r.outcome];
        return (
          <li key={r.layer} className="flex items-start gap-3 px-4 py-3">
            <span className={`mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-muted ${o.cls}`}>{o.icon}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium">{LAYER_COPY[r.layer].name}</span>
                <span className={`font-mono text-xs uppercase tracking-wider ${o.cls}`}>{o.label}</span>
              </div>
              <p className="text-sm text-fg-muted">{notes?.[r.layer] ?? LAYER_COPY[r.layer].question}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
