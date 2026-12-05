"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { takePolicyHandoff } from "@/client/handoff";
import { CONDITION_META, describeCondition } from "@/domain/policy/conditions";
import { circuitDocument, compilePolicy, evaluateCompiled, varName } from "@/domain/policy/engine";
import { type EvidenceInput, EvidenceInputSchema, manualEvidence, mapEvidence } from "@/domain/policy/evidence";
import type { Tri } from "@/domain/policy/logic";
import { parsePolicyObject } from "@/domain/policy/parser";
import type { Policy } from "@/domain/policy/schema";
import { POLICY_TEMPLATES } from "@/domain/policy/templates";
import { listCredentials } from "@/repositories/db";
import { Button } from "@/components/ui/button";
import { LiveBadge } from "@/components/ui/preview";
import { Segmented, Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { downloadBytes, errMsg, useLocal } from "@/components/local/use-local";
import { buildPackage } from "@/services/issuance";
import { checkPolicy, circuitFilename, evidenceFromVerification, listPolicyChoices, type PolicyCheck } from "@/services/policies";
import { buildPolicyJsonReport, policyReportFilename, renderPolicyPdf } from "@/services/policy-report";
import { recordVerification, verifyPackage } from "@/services/verify";
import { MAX_DRAWN_GATES } from "./nand-graph";
import { TapeoutPanel } from "./tapeout-panel";
import { CircuitFacts, CircuitHonestyNote, EvidenceTable, ExplanationList, ExpressionBlock, outcomeSummary, PolicyOutcomeBadge, TriPicker, TruthTable } from "./policy-shared";

const NandGraph = dynamic(() => import("./nand-graph"), {
  ssr: false,
  loading: () => (
    <div role="status" className="skeleton h-[26rem] rounded-lg">
      <span className="sr-only">Loading circuit diagram…</span>
    </div>
  ),
});

type Source = "manual" | "credential";
const selectCls = "mt-1 h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface-raised px-3 text-base sm:text-sm";

export function CircuitExplorer() {
  const toast = useToast();
  const choices = useLocal(() => listPolicyChoices());
  const creds = useLocal(() => listCredentials().catch(() => ({ items: [], corrupted: [] })));
  const [policy, setPolicy] = useState<Policy>(POLICY_TEMPLATES[0]);
  const [source, setSource] = useState<Source>("manual");
  const [values, setValues] = useState<Record<string, Tri>>({});
  const [credId, setCredId] = useState("");
  const [engine, setEngine] = useState<{ evidence: EvidenceInput; label: string; credentialId?: string; from: string } | null>(null);
  const [check, setCheck] = useState<PolicyCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(Number.MAX_SAFE_INTEGER);
  const [view, setView] = useState("diagram");

  // One-shot handoff from the editor (a draft policy) or a verifier (policy id + evidence).
  useEffect(() => {
    const h = takePolicyHandoff() as { kind?: string; policy?: unknown; policyId?: string; evidence?: unknown; label?: string; credentialId?: string } | null;
    if (!h) return;
    // Deferred so the effect body itself never sets state (react-hooks/set-state-in-effect).
    queueMicrotask(() => {
      if (h.kind === "policy") {
        const r = parsePolicyObject(h.policy);
        if (r.ok) setPolicy(r.policy);
      }
      if (h.kind === "evidence") {
        const ev = EvidenceInputSchema.safeParse(h.evidence);
        const p = POLICY_TEMPLATES.find((t) => t.id === h.policyId);
        if (ev.success) {
          setEngine({ evidence: ev.data, label: typeof h.label === "string" ? h.label.slice(0, 200) : "credential", credentialId: typeof h.credentialId === "string" ? h.credentialId : undefined, from: "verifier" });
          setSource("credential");
        }
        if (p) setPolicy(p);
        else if (typeof h.policyId === "string")
          void listPolicyChoices().then((c) => {
            const s = c.items.find((x) => x.id === h.policyId);
            if (s) setPolicy(s.policy);
          });
      }
    });
  }, []);

  const compiled = useMemo(() => compilePolicy(policy), [policy]);
  const manual: Tri[] = compiled.variables.map((v) => values[v.key] ?? "T");
  const evidence = compiled.ok ? (source === "credential" && engine ? mapEvidence(compiled.variables, engine.evidence) : manualEvidence(compiled.variables, manual)) : [];
  const evaluation = compiled.ok ? evaluateCompiled(compiled, evidence) : null;
  const assignment = evidence.map((e) => e.value);
  const c = compiled.circuit;
  const gateCount = c?.gateCount ?? 0;
  const shown = Math.min(step, gateCount);
  const done = shown >= gateCount;

  const name = useMemo(() => {
    const names = new Map<number, string>([[0, "0"], [1, "1"]]);
    c?.inputs.forEach((i) => names.set(i.signal, `${varName(i.variable)}.${i.rail}`));
    c?.gates.forEach((g) => names.set(g.out, `g${g.out}`));
    return (s: number) => names.get(s) ?? `s${s}`;
  }, [c]);

  async function verifyLocal(id: string) {
    setCredId(id);
    if (!id) return setEngine(null);
    const stored = creds.data?.items.find((x) => x.id === id);
    if (!stored) return;
    setBusy(true);
    try {
      const report = await verifyPackage(await buildPackage(stored, true), stored.credential);
      await recordVerification(report, `${stored.credential.credentialSubject.achievement.title} (circuit explorer)`);
      setEngine({ evidence: evidenceFromVerification(report), label: stored.credential.credentialSubject.achievement.title, credentialId: stored.id, from: "local credential" });
      setStep(Number.MAX_SAFE_INTEGER);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function report(kind: "json" | "pdf") {
    if (!engine) return;
    try {
      const chk = check?.compiled.policy === policy && check.subject.checkedAt === engine.evidence.checkedAt ? check : await checkPolicy(policy, engine.evidence, { label: engine.label, credentialId: engine.credentialId });
      setCheck(chk);
      const json = await buildPolicyJsonReport(chk);
      if (kind === "json") downloadBytes(policyReportFilename(json, "json"), new TextEncoder().encode(JSON.stringify(json, null, 2)), "application/json");
      else downloadBytes(policyReportFilename(json, "pdf"), await renderPolicyPdf(json), "application/pdf");
    } catch (e) {
      toast(errMsg(e), "error");
    }
  }

  const allChoices = choices.data?.items ?? POLICY_TEMPLATES.map((p) => ({ id: p.id, name: p.name, source: "template" as const, policy: p }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface-raised p-4 md:grid-cols-2">
        <div>
          <label className="block text-sm font-medium" htmlFor="ex-policy">
            Policy
          </label>
          <select
            id="ex-policy"
            className={selectCls}
            value={allChoices.some((x) => x.id === policy.id && x.policy === policy) ? policy.id : "__current"}
            onChange={(e) => {
              const p = allChoices.find((x) => x.id === e.target.value);
              if (p) {
                setPolicy(p.policy);
                setStep(Number.MAX_SAFE_INTEGER);
              }
            }}
          >
            {!allChoices.some((x) => x.id === policy.id && x.policy === policy) ? <option value="__current">{policy.name} (from the editor)</option> : null}
            <optgroup label="Templates">
              {allChoices.filter((x) => x.source === "template").map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </optgroup>
            {allChoices.some((x) => x.source === "saved") ? (
              <optgroup label="Your policies">
                {allChoices.filter((x) => x.source === "saved").map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium">Input evidence</p>
          <Segmented<Source>
            className="mt-1"
            label="Input evidence source"
            value={source}
            onChange={setSource}
            options={[
              { value: "manual", label: "What-if inputs" },
              { value: "credential", label: "Verified credential" },
            ]}
          />
        </div>
        {source === "credential" ? (
          <div className="md:col-span-2">
            <label className="block text-sm font-medium" htmlFor="ex-cred">
              Verify a credential stored in this browser
            </label>
            <select id="ex-cred" className={selectCls} value={credId} disabled={busy} onChange={(e) => void verifyLocal(e.target.value)}>
              <option value="">{engine?.from === "verifier" ? `Evidence from the verifier: ${engine.label}` : creds.loading ? "Loading…" : creds.data?.items.length ? "Choose a credential…" : "No credentials yet: issue one or seed demo data"}</option>
              {(creds.data?.items ?? []).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.credential.credentialSubject.achievement.title} · {x.credential.credentialSubject.name} · v{x.credential.version}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-fg-muted">The credential is verified by the cryptographic engine first; its results become the circuit inputs.</p>
          </div>
        ) : null}
      </div>

      {!compiled.ok ? (
        <p role="alert" className="text-sm text-state-invalid">
          This policy has problems ({compiled.issues[0]?.message}). Fix it in the editor first.
        </p>
      ) : null}

      {evaluation && c ? (
        <>
          <section aria-labelledby="ex-result" className="rounded-lg border border-border bg-surface-raised p-4 sm:p-5" data-testid="explorer-result" data-outcome={evaluation.outcome}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="ex-result" className="sr-only">
                Evaluation result
              </h2>
              <div className="flex flex-wrap items-center gap-3" aria-live="polite">
                <PolicyOutcomeBadge outcome={evaluation.outcome} size="lg" />
                {source === "credential" && engine ? (
                  <span className="inline-flex items-center gap-2 text-sm text-fg-muted">
                    Verification state <VerificationStateBadge state={engine.evidence.state} size="sm" /> (unchanged by the policy)
                  </span>
                ) : (
                  <span className="text-sm text-gold-text">What-if inputs: not a verification result</span>
                )}
              </div>
              <LiveBadge />
            </div>
            <p className="mt-2 text-sm text-fg-muted">{outcomeSummary(evaluation.outcome)}</p>
            <p className="mt-1 digest text-fg-subtle">
              inputs 0x{evaluation.simulation.inputsPacked || "—"} → outputs 0x{evaluation.simulation.outputsPacked} (bit 0 PASS, bit 1 FAIL) · reference evaluator {evaluation.consistent ? "agrees" : "DISAGREES"}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => void circuitDocument(compiled).then((d) => downloadBytes(circuitFilename(policy), new TextEncoder().encode(JSON.stringify(d, null, 2) + "\n"), "application/json"))}>
                Download circuit JSON
              </Button>
              {source === "credential" && engine ? (
                <>
                  <Button size="sm" variant="secondary" onClick={() => void report("pdf")}>
                    Policy report PDF
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => void report("json")}>
                    Policy report JSON
                  </Button>
                </>
              ) : null}
              <Link className="inline-flex min-h-9 items-center px-2 text-sm font-medium text-brand-text underline underline-offset-2" href={POLICY_TEMPLATES.some((t) => t.id === policy.id) ? `/app/policies/${policy.id}` : `/app/policies/editor?id=${encodeURIComponent(policy.id)}`}>
                Edit this policy
              </Link>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section aria-labelledby="ex-policy-title" className="min-w-0 space-y-3 rounded-lg border border-border bg-surface-raised p-4">
              <h2 id="ex-policy-title" className="font-medium">
                Policy (human-readable)
              </h2>
              <p className="text-sm text-fg-muted">{policy.description}</p>
              <ul className="space-y-1 text-sm">
                {compiled.variables.map((v) => (
                  <li key={v.key}>
                    <span className="digest mr-2 text-fg-muted">{varName(v.index)}</span>
                    {describeCondition(v.condition)} <span className="text-xs text-fg-subtle">· {CONDITION_META[v.condition.type].group}</span>
                  </li>
                ))}
              </ul>
              <h3 className="pt-2 font-medium">Generated Boolean expression</h3>
              <ExpressionBlock compiled={compiled} />
            </section>
            <section aria-labelledby="ex-inputs-title" className="min-w-0 space-y-3">
              <h2 id="ex-inputs-title" className="font-medium">
                Input evidence
              </h2>
              {source === "manual" ? (
                <ul className="space-y-2.5 rounded-lg border border-border bg-surface-raised p-4">
                  {compiled.variables.map((v) => (
                    <li key={v.key} className="space-y-1">
                      <p className="text-sm">
                        <span className="digest mr-1.5 text-fg-muted">{varName(v.index)}</span>
                        {describeCondition(v.condition)}
                      </p>
                      <TriPicker
                        label={`Value of ${varName(v.index)}`}
                        value={values[v.key] ?? "T"}
                        onChange={(t) => {
                          setValues((x) => ({ ...x, [v.key]: t }));
                          setStep(Number.MAX_SAFE_INTEGER);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              ) : engine ? (
                <EvidenceTable evidence={evidence} />
              ) : (
                <p className="rounded-lg border border-dashed border-border-strong p-4 text-sm text-fg-muted">Choose a credential above. Until then nothing is evaluated from real evidence.</p>
              )}
              <CircuitHonestyNote />
            </section>
          </div>

          <TapeoutPanel circuit={c} inputsPacked={evaluation.simulation.inputsPacked} localOutcome={evaluation.outcome} fromCredential={source === "credential" && engine !== null} />

          <section aria-labelledby="ex-circuit-title" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="ex-circuit-title" className="font-display text-lg font-medium">
                NAND circuit
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-fg-muted" aria-live="polite">
                  {done ? "All gates evaluated" : `Gate ${shown} of ${gateCount}`}
                </span>
                <Button size="sm" variant="secondary" onClick={() => setStep(0)} disabled={shown === 0}>
                  Reset
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setStep(Math.min(shown + 1, gateCount))} disabled={done}>
                  Step
                </Button>
                <Button size="sm" onClick={() => setStep(gateCount)} disabled={done}>
                  Run all
                </Button>
              </div>
            </div>
            <CircuitFacts compiled={compiled} />
            <Tabs
              label="Circuit views"
              value={view}
              onChange={setView}
              tabs={[
                { id: "diagram", label: "Diagram" },
                { id: "gates", label: "Gate list" },
                { id: "truth", label: "Truth table" },
                { id: "steps", label: "Step-by-step" },
              ]}
            >
              {(v) => (
                <div className="pt-3">
                  {v === "diagram" ? gateCount > MAX_DRAWN_GATES ? <p className="text-sm text-fg-muted">This circuit has {gateCount} gates; diagrams are limited to {MAX_DRAWN_GATES}. Use the gate list.</p> : <NandGraph circuit={c} signals={evaluation.simulation.signals} step={shown} name={name} /> : null}
                  {v === "gates" ? (
                    <ol tabIndex={0} aria-label="NAND gates in evaluation order" className="max-h-[28rem] divide-y divide-border overflow-y-auto rounded-lg border border-border bg-surface-raised" data-testid="gate-list">
                      {c.gates.map((g, i) => {
                        const evaluated = i < shown;
                        const current = i === shown - 1;
                        const val = evaluation.simulation.signals[g.out];
                        const out = g.out === c.outputs[0] ? "PASS" : g.out === c.outputs[1] ? "FAIL" : null;
                        return (
                          <li key={g.out} className={`grid grid-cols-[3.5rem_1fr_auto] items-center gap-3 px-4 py-2 text-sm ${current ? "bg-brand-soft" : ""}`} aria-current={current ? "step" : undefined}>
                            <span className="digest text-fg-muted">{name(g.out)}</span>
                            <span className="digest min-w-0 break-words">
                              NAND({name(g.a)}, {name(g.b)}) <span className="text-fg-subtle">· {g.role}{g.rail !== "out" ? ` ${g.rail} rail` : ""}</span>
                              {out ? <strong className="ml-2 text-brand-text">→ {out}</strong> : null}
                            </span>
                            <span className={`inline-flex size-7 items-center justify-center rounded-md text-xs font-bold ${!evaluated ? "bg-surface-muted text-fg-subtle" : val ? "bg-brand text-brand-fg" : "bg-surface-sunken text-fg"}`}>
                              {evaluated ? val : "·"}
                              <span className="sr-only">{evaluated ? "" : "not yet evaluated"}</span>
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  ) : null}
                  {v === "truth" ? <TruthTable compiled={compiled} current={assignment} /> : null}
                  {v === "steps" ? <ExplanationList steps={evaluation.steps} /> : null}
                </div>
              )}
            </Tabs>
          </section>
        </>
      ) : null}
    </div>
  );
}
