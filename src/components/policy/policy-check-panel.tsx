"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { stashPolicyHandoff } from "@/client/handoff";
import type { EvidenceInput } from "@/domain/policy/evidence";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { downloadBytes, errMsg, useLocal } from "@/components/local/use-local";
import { checkPolicy, listPolicyChoices, type PolicyCheck } from "@/services/policies";
import { buildPolicyJsonReport, policyReportFilename, renderPolicyPdf } from "@/services/policy-report";
import { EvidenceTable, outcomeSummary, PolicyOutcomeBadge } from "./policy-shared";

/**
 * Applies a PolicyEngine policy to a finished verification. The verification
 * state above is never changed; the policy outcome is shown separately.
 */
export function PolicyCheckPanel({ evidence, label, credentialId, defaultPolicy = "academic-qualification" }: { evidence: EvidenceInput; label: string; credentialId?: string; defaultPolicy?: string }) {
  const id = useId();
  const router = useRouter();
  const toast = useToast();
  const choices = useLocal(() => listPolicyChoices());
  const [policyId, setPolicyId] = useState(defaultPolicy);
  const [check, setCheck] = useState<PolicyCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const items = choices.data?.items ?? [];

  async function apply() {
    const choice = items.find((c) => c.id === policyId);
    if (!choice) return;
    setBusy(true);
    try {
      setCheck(await checkPolicy(choice.policy, evidence, { label, credentialId }));
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function download(kind: "json" | "pdf") {
    if (!check) return;
    const json = await buildPolicyJsonReport(check);
    if (kind === "json") downloadBytes(policyReportFilename(json, "json"), new TextEncoder().encode(JSON.stringify(json, null, 2)), "application/json");
    else downloadBytes(policyReportFilename(json, "pdf"), await renderPolicyPdf(json), "application/pdf");
  }

  return (
    <section aria-labelledby={`${id}-t`} className="rounded-lg border border-border bg-surface-raised p-4 sm:p-5" data-testid="policy-check">
      <h3 id={`${id}-t`} className="flex items-center gap-2 font-medium">
        <Icon.Policy className="size-4 text-brand-text" /> Apply a policy
      </h3>
      <p className="mt-1 text-sm text-fg-muted">The verification results above become the circuit’s inputs. Policy compliance is reported separately and never changes the verification state.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label className="block text-sm font-medium" htmlFor={`${id}-p`}>
            Policy
          </label>
          <select
            id={`${id}-p`}
            className="mt-1 h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface px-3 text-base sm:text-sm"
            value={policyId}
            disabled={choices.loading}
            onChange={(e) => {
              setPolicyId(e.target.value);
              setCheck(null);
            }}
          >
            {items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.source === "saved" ? " (yours)" : ""}
              </option>
            ))}
          </select>
        </div>
        <Button onClick={() => void apply()} disabled={busy || choices.loading || !items.length}>
          {busy ? "Evaluating…" : "Evaluate policy"}
        </Button>
      </div>
      {choices.error ? <p className="mt-2 text-sm text-state-invalid">Could not load policies: {choices.error}</p> : null}

      {check ? (
        <div className="mt-4 space-y-3" data-testid="policy-check-result" data-outcome={check.evaluation.outcome}>
          <div className="flex flex-wrap items-center gap-3" aria-live="polite">
            <PolicyOutcomeBadge outcome={check.evaluation.outcome} />
            <span className="text-sm text-fg-muted">{check.compiled.stats.nandGates} NAND gates · verification state unchanged ({check.subject.state})</span>
          </div>
          <p className="text-sm text-fg-muted">{outcomeSummary(check.evaluation.outcome)}</p>
          <EvidenceTable evidence={check.evaluation.evidence} />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                stashPolicyHandoff({ kind: "evidence", policyId, evidence, label, credentialId });
                router.push("/app/circuits");
              }}
            >
              <Icon.Circuit className="size-4" /> Open in circuit explorer
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void download("pdf")}>
              Policy report PDF
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void download("json")}>
              Policy report JSON
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
