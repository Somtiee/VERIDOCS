"use client";

import Link from "next/link";
import { useState } from "react";
import { varName } from "@/domain/policy/engine";
import { TRI_LABEL } from "@/domain/policy/logic";
import type { StoredCredential } from "@/repositories/db";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { LAYER_COPY } from "@/components/verification/layer-list";
import { StepHeading } from "@/components/local/privacy-pass-shared";
import { errMsg } from "@/components/local/use-local";
import { DEMO_POLICY_ID, demoApplyPolicy, demoIssueDegree, demoRevoke, demoVerify } from "@/services/policy-demo";
import type { PolicyCheck } from "@/services/policies";
import type { VerificationReport } from "@/services/verify";
import { CircuitHonestyNote, EvidenceTable, PolicyOutcomeBadge, TriBadge } from "./policy-shared";

type Demo = { stored?: StoredCredential; v1?: VerificationReport; p1?: PolicyCheck; revokedAt?: string; v2?: VerificationReport; p2?: PolicyCheck };

function Layers({ report }: { report: VerificationReport }) {
  return (
    <ul className="mt-3 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
      {report.results.map((r) => (
        <li key={r.layer} className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-1.5">
          <span>{LAYER_COPY[r.layer].name}</span>
          <span className={`text-xs font-semibold uppercase tracking-wider ${r.outcome === "pass" ? "text-state-verified" : r.outcome === "fail" ? "text-state-invalid" : "text-fg-muted"}`}>{r.outcome}</span>
        </li>
      ))}
    </ul>
  );
}

export function PolicyDemo() {
  const [d, setD] = useState<Demo>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function step(n: number) {
    setBusy(n);
    setError(null);
    try {
      const now = new Date();
      if (n === 1) setD({ stored: await demoIssueDegree(now) });
      const s = d.stored;
      if (n === 2 && s) {
        const v1 = await demoVerify(s, now);
        setD((x) => ({ ...x, v1 }));
      }
      if (n === 3 && s && d.v1) {
        const p1 = await demoApplyPolicy(s, d.v1);
        setD((x) => ({ ...x, p1 }));
      }
      if (n === 4 && s) {
        const rec = await demoRevoke(s, now);
        setD((x) => ({ ...x, revokedAt: rec.createdAt }));
      }
      if (n === 5 && s) {
        const v2 = await demoVerify(s, now);
        setD((x) => ({ ...x, v2 }));
      }
      if (n === 6 && s && d.v2) {
        const p2 = await demoApplyPolicy(s, d.v2);
        setD((x) => ({ ...x, p2 }));
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  const done = [!!d.stored, !!d.v1, !!d.p1, !!d.revokedAt, !!d.v2, !!d.p2];
  const next = done.indexOf(false) + 1;
  const card = (n: number, title: string, body: React.ReactNode, action: string) => {
    const enabled = next === n;
    return (
      <li className={`rounded-lg border bg-surface-raised p-4 sm:p-5 ${enabled ? "border-brand" : "border-border"}`} aria-current={enabled ? "step" : undefined}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StepHeading n={n} id={`demo-step-${n}`}>
            {title}
          </StepHeading>
          {done[n - 1] ? (
            <span className="inline-flex items-center gap-1 text-sm font-medium text-state-verified">
              <Icon.Check className="size-4" /> Done
            </span>
          ) : (
            <Button onClick={() => void step(n)} disabled={!enabled || busy !== null} data-testid={`demo-step-${n}`}>
              {busy === n ? "Working…" : action}
            </Button>
          )}
        </div>
        {done[n - 1] ? <div className="mt-3">{body}</div> : null}
      </li>
    );
  };

  const c = d.stored?.credential;
  return (
    <div className="space-y-6">
      <CircuitHonestyNote />
      {error ? (
        <p role="alert" className="rounded-md border border-state-invalid/40 bg-surface p-3 text-sm text-state-invalid">
          {error}
        </p>
      ) : null}
      <ol className="space-y-4">
        {card(
          1,
          "Issue a synthetic degree",
          c ? (
            <p className="text-sm">
              <span className="font-medium">{c.credentialSubject.achievement.title}</span> for {c.credentialSubject.name}, signed by {c.issuer.name} with a non-extractable P-256 key. The demo issuer is marked trusted in your local registry.
            </p>
          ) : null,
          "Issue degree",
        )}
        {card(
          2,
          "Verify it",
          d.v1 ? (
            <div data-testid="demo-v1" data-state={d.v1.state}>
              <VerificationStateBadge state={d.v1.state} size="lg" />
              <Layers report={d.v1} />
            </div>
          ) : null,
          "Verify",
        )}
        {card(
          3,
          "Apply the academic qualification policy",
          d.p1 ? (
            <div className="space-y-3" data-testid="demo-p1" data-outcome={d.p1.evaluation.outcome}>
              <div className="flex flex-wrap items-center gap-3">
                <PolicyOutcomeBadge outcome={d.p1.evaluation.outcome} size="lg" />
                <span className="text-sm text-fg-muted">Verification state stays {d.p1.subject.state}.</span>
              </div>
              <EvidenceTable evidence={d.p1.evaluation.evidence} />
            </div>
          ) : null,
          "Apply policy",
        )}
        {card(
          4,
          "Revoke the credential",
          d.revokedAt ? <p className="text-sm">The issuer signed a revocation record at {d.revokedAt.slice(0, 19).replace("T", " ")} UTC. It is stored in this browser’s lifecycle store.</p> : null,
          "Revoke",
        )}
        {card(
          5,
          "Verify again",
          d.v2 ? (
            <div data-testid="demo-v2" data-state={d.v2.state}>
              <VerificationStateBadge state={d.v2.state} size="lg" />
              <Layers report={d.v2} />
            </div>
          ) : null,
          "Verify again",
        )}
        {card(
          6,
          "Apply the policy again",
          d.p2 && d.p1 ? (
            <div className="space-y-3" data-testid="demo-p2" data-outcome={d.p2.evaluation.outcome}>
              <div className="flex flex-wrap items-center gap-3">
                <PolicyOutcomeBadge outcome={d.p2.evaluation.outcome} size="lg" />
                <span className="text-sm text-fg-muted">Verification state: {d.p2.subject.state} (reported by the engine; the policy did not change it).</span>
              </div>
              <div className="relative overflow-x-auto rounded-lg border border-border bg-surface-raised">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Circuit inputs before and after revocation</caption>
                  <thead className="border-b border-border">
                    <tr>
                      <th scope="col" className="px-3 py-2 label-caps">Input</th>
                      <th scope="col" className="px-3 py-2 label-caps">Before</th>
                      <th scope="col" className="px-3 py-2 label-caps">After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {d.p2.evaluation.evidence.map((e) => {
                      const before = d.p1?.evaluation.evidence.find((x) => x.variable === e.variable)?.value ?? "U";
                      const changed = before !== e.value;
                      return (
                        <tr key={e.variable} className={changed ? "bg-gold-soft" : ""} data-changed={changed || undefined}>
                          <th scope="row" className="px-3 py-2 font-normal">
                            <span className="digest mr-1.5 text-fg-muted">{varName(e.variable)}</span>
                            {e.description}
                            {changed ? <span className="sr-only"> (changed from {TRI_LABEL[before]} to {TRI_LABEL[e.value]})</span> : null}
                          </th>
                          <td className="px-3 py-2">
                            <TriBadge value={before} />
                          </td>
                          <td className="px-3 py-2">
                            <TriBadge value={e.value} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-sm text-fg-muted">
                Only the revocation input changed. Because the policy is an AND of its conditions, one FALSE input makes the whole policy FALSE. Explore the same circuit gate by gate in the{" "}
                <Link className="font-medium text-brand-text underline underline-offset-2" href={`/app/policies/${DEMO_POLICY_ID}`}>
                  policy editor
                </Link>{" "}
                or the{" "}
                <Link className="font-medium text-brand-text underline underline-offset-2" href="/app/circuits">
                  circuit explorer
                </Link>
                .
              </p>
            </div>
          ) : null,
          "Apply policy again",
        )}
      </ol>
      {done.every(Boolean) ? (
        <Button variant="secondary" onClick={() => setD({})}>
          Run the demo again
        </Button>
      ) : null}
    </div>
  );
}
