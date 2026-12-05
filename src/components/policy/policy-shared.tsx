"use client";

import { useState } from "react";
import { CONDITION_META } from "@/domain/policy/conditions";
import { type CompiledPolicy, varName } from "@/domain/policy/engine";
import type { ConditionEvidence } from "@/domain/policy/evidence";
import type { ExplanationStep } from "@/domain/policy/explain";
import { OUTCOME_LABEL, type PolicyOutcome, TRI_LABEL, type Tri } from "@/domain/policy/logic";
import type { PolicyIssue } from "@/domain/policy/parser";
import { rowCount, type TableMode, truthTablePage, TRUTH_TABLE_LIMITS } from "@/domain/policy/truth-table";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { Segmented } from "@/components/ui/tabs";

const OUTCOME_STYLE: Record<PolicyOutcome, { tone: string; icon: React.ReactNode; summary: string }> = {
  SATISFIED: { tone: "text-state-verified", icon: <Icon.Check className="size-4" />, summary: "Every required condition is TRUE according to the verification evidence." },
  NOT_SATISFIED: { tone: "text-state-invalid", icon: <Icon.Close className="size-4" />, summary: "At least one required condition is FALSE." },
  UNRESOLVED: { tone: "text-state-indeterminate", icon: <Icon.Clock className="size-4" />, summary: "No condition is decisively FALSE, but some evidence is unavailable or unknown, so the policy cannot be satisfied." },
};

export function PolicyOutcomeBadge({ outcome, size = "md" }: { outcome: PolicyOutcome; size?: "md" | "lg" }) {
  const s = OUTCOME_STYLE[outcome];
  return (
    <span data-outcome={outcome} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-current/30 bg-surface font-semibold ${size === "lg" ? "px-3.5 py-1.5 text-base" : "px-2.5 py-1 text-sm"} ${s.tone}`}>
      {s.icon}
      {OUTCOME_LABEL[outcome]}
    </span>
  );
}
export const outcomeSummary = (o: PolicyOutcome) => OUTCOME_STYLE[o].summary;

const TRI_STYLE: Record<Tri, string> = { T: "text-state-verified", F: "text-state-invalid", U: "text-state-indeterminate" };
const TRI_GLYPH: Record<Tri, string> = { T: "✓", F: "✕", U: "?" };

export function TriBadge({ value, compact = false }: { value: Tri; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-current/25 bg-surface px-1.5 py-0.5 font-mono text-xs font-semibold ${TRI_STYLE[value]}`}>
      <span aria-hidden="true">{TRI_GLYPH[value]}</span>
      {compact ? <span className="sr-only">{TRI_LABEL[value]}</span> : TRI_LABEL[value]}
    </span>
  );
}

export function TriPicker({ label, value, onChange }: { label: string; value: Tri; onChange: (v: Tri) => void }) {
  return (
    <Segmented<Tri>
      label={label}
      value={value}
      onChange={onChange}
      options={[
        { value: "T", label: <span className="text-state-verified">True</span> },
        { value: "F", label: <span className="text-state-invalid">False</span> },
        { value: "U", label: <span className="text-state-indeterminate">Unknown</span> },
      ]}
    />
  );
}

export function CircuitHonestyNote() {
  return (
    <p className="flex gap-2 rounded-md border border-border bg-surface-muted/50 p-3 text-xs leading-relaxed text-fg-muted">
      <Icon.Info className="mt-0.5 size-4 shrink-0 text-brand-text" />
      <span>
        Signatures and document hashes are checked by the cryptographic verification engine (Web Crypto). The circuit only combines those results as Boolean inputs; it performs no cryptographic verification. UNKNOWN evidence stays UNKNOWN and is never counted as a pass.
      </span>
    </p>
  );
}

const ORIGIN_LABEL: Record<ConditionEvidence["origin"], string> = { "verification-engine": "Verification engine", claims: "Signed claims", manual: "Manual (what-if)" };

export function EvidenceTable({ evidence, caption = "Circuit inputs and the evidence behind them" }: { evidence: ConditionEvidence[]; caption?: string }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface-raised">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border bg-surface-muted/50 max-sm:hidden">
          <tr>
            <th scope="col" className="px-3 py-2 label-caps">Input</th>
            <th scope="col" className="px-3 py-2 label-caps">Value</th>
            <th scope="col" className="px-3 py-2 label-caps">Evidence</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {evidence.map((e) => (
            <tr key={e.variable} className="max-sm:block max-sm:px-3 max-sm:py-2.5" data-testid="evidence-row" data-value={e.value}>
              <th scope="row" className="px-3 py-2.5 align-top font-normal max-sm:block max-sm:p-0">
                <span className="digest mr-1.5 text-fg-muted">{varName(e.variable)}</span>
                <span className="font-medium">{e.description}</span>
              </th>
              <td className="px-3 py-2.5 align-top max-sm:block max-sm:px-0 max-sm:py-1">
                <TriBadge value={e.value} />
              </td>
              <td className="px-3 py-2.5 align-top text-fg-muted max-sm:block max-sm:p-0">
                <span className="label-caps mr-1.5">{ORIGIN_LABEL[e.origin]}</span>
                {e.code ? <span className="digest mr-1.5 text-fg-subtle">{e.layer}: {e.code}</span> : null}
                <span className="block text-xs sm:inline">{e.basis}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ExplanationList({ steps, labelFor }: { steps: ExplanationStep[]; labelFor?: (nodeId: string) => string }) {
  return (
    <ol className="space-y-1.5" aria-label="Step-by-step evaluation">
      {steps.map((s, i) => (
        <li key={s.nodeId} className="flex gap-3 rounded-md border border-border bg-surface px-3 py-2 text-sm">
          <span className="digest w-6 shrink-0 pt-0.5 text-fg-subtle">{i + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="digest mr-1.5 text-fg-muted">{labelFor ? labelFor(s.nodeId) : s.nodeId}</span>
            {s.text}
          </span>
          <TriBadge value={s.value} compact />
        </li>
      ))}
    </ol>
  );
}

export function CircuitFacts({ compiled }: { compiled: CompiledPolicy }) {
  const s = compiled.stats;
  const facts: [string, React.ReactNode][] = [
    ["Conditions", s.conditions],
    ["Logic gates", s.logicGates],
    ["Logic depth", s.logicDepth],
    ["NAND gates", <span key="n" data-testid="nand-count">{s.nandGates}</span>],
    ["NAND depth", s.nandDepth],
    ["Circuit pins", compiled.circuit ? `${compiled.circuit.nIn} in · 2 out` : "—"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border text-sm sm:grid-cols-3">
      {facts.map(([k, v]) => (
        <div key={k} className="bg-surface-raised px-3 py-2.5">
          <dt className="label-caps">{k}</dt>
          <dd className="mt-0.5 font-display text-xl font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function IssueList({ issues, onSelect }: { issues: PolicyIssue[]; onSelect?: (nodeId: string) => void }) {
  if (!issues.length) return null;
  return (
    <div role="alert" className="rounded-lg border border-state-invalid/40 bg-surface-raised p-3" data-testid="policy-issues">
      <p className="flex items-center gap-2 text-sm font-semibold text-state-invalid">
        <Icon.Alert className="size-4" /> {issues.length} problem{issues.length === 1 ? "" : "s"}: the policy cannot be compiled until fixed
      </p>
      <ul className="mt-2 space-y-1 text-sm">
        {issues.map((i, k) => (
          <li key={k} className="flex flex-wrap items-baseline gap-2">
            <span className="digest text-fg-subtle">{i.code}</span>
            <span>{i.message}</span>
            {i.nodeId && onSelect ? (
              <button type="button" className="min-h-8 text-xs font-medium text-brand-text underline underline-offset-2" onClick={() => onSelect(i.nodeId!)}>
                Select node
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Paginated Kleene (3ⁿ) or Boolean (2ⁿ) truth table; every row is simulated on the circuit and compared with the reference evaluator. */
export function TruthTable({ compiled, current }: { compiled: CompiledPolicy; current?: Tri[] }) {
  const [mode, setMode] = useState<TableMode>("boolean");
  const [page, setPage] = useState(0);
  const n = compiled.variables.length;
  if (!compiled.ok || !compiled.circuit || !compiled.normalized) return <p className="text-sm text-fg-muted">Fix the policy problems to see its truth table.</p>;
  if (n > TRUTH_TABLE_LIMITS.maxVariables) return <p className="text-sm text-fg-muted">Truth tables are limited to {TRUTH_TABLE_LIMITS.maxVariables} conditions.</p>;
  const size = 32;
  const total = rowCount(n, mode);
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(page, pages - 1);
  const { rows } = truthTablePage(compiled.normalized, compiled.circuit, n, { mode, offset: p * size, limit: size });
  const mismatches = rows.filter((r) => r.expected !== r.circuit).length;
  return (
    <section aria-labelledby="tt-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="tt-title" className="font-medium">
          Truth table <span className="text-sm font-normal text-fg-muted">· {total.toLocaleString()} rows</span>
        </h3>
        <Segmented<TableMode>
          label="Truth table values"
          value={mode}
          onChange={(m) => {
            setMode(m);
            setPage(0);
          }}
          options={[
            { value: "boolean", label: "TRUE / FALSE" },
            { value: "kleene", label: "With UNKNOWN" },
          ]}
        />
      </div>
      <div className="relative overflow-x-auto rounded-lg border border-border bg-surface-raised" tabIndex={0} role="region" aria-label="Truth table rows">
        <table className="w-full min-w-max text-center text-sm">
          <caption className="sr-only">
            Every combination of inputs for {compiled.policy.name}, page {p + 1} of {pages}. Each row is simulated on the NAND circuit and compared with the reference evaluator.
          </caption>
          <thead className="border-b border-border">
            <tr>
              <th scope="col" className="px-2 py-2 label-caps">#</th>
              {compiled.variables.map((v) => (
                <th key={v.index} scope="col" className="px-2 py-2 label-caps" title={CONDITION_META[v.condition.type].label}>
                  {varName(v.index)}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 label-caps">Circuit</th>
              <th scope="col" className="px-3 py-2 label-caps">Matches reference</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => {
              const isCurrent = current && current.length === n && current.every((v, i) => v === r.inputs[i]);
              return (
                <tr key={r.row} className={isCurrent ? "bg-gold-soft" : ""} aria-current={isCurrent ? "true" : undefined}>
                  <td className="px-2 py-1 digest text-fg-subtle">{r.row}</td>
                  {r.inputs.map((v, i) => (
                    <td key={i} className={`px-2 py-1 font-mono ${TRI_STYLE[v]}`}>
                      <span aria-hidden="true">{v === "T" ? "1" : v === "F" ? "0" : "?"}</span>
                      <span className="sr-only">{TRI_LABEL[v]}</span>
                    </td>
                  ))}
                  <td className="px-3 py-1">
                    <span className={`text-xs font-semibold ${OUTCOME_STYLE[r.circuit].tone}`}>{OUTCOME_LABEL[r.circuit].replace("Policy ", "")}</span>
                  </td>
                  <td className="px-3 py-1 text-xs">{r.expected === r.circuit ? "✓ yes" : <strong className="text-state-invalid">✕ no</strong>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-fg-muted">
          1 = TRUE, 0 = FALSE, ? = UNKNOWN. {mismatches === 0 ? "All rows on this page match the reference evaluator." : `${mismatches} mismatch(es) on this page.`} {current ? "The highlighted row is the current input." : null}
        </p>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" disabled={p === 0} onClick={() => setPage(p - 1)}>
            Previous
          </Button>
          <span className="tabular-nums text-fg-muted">
            {p + 1} / {pages}
          </span>
          <Button size="sm" variant="secondary" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>
            Next
          </Button>
        </div>
      </div>
    </section>
  );
}

export function ExpressionBlock({ compiled }: { compiled: CompiledPolicy }) {
  if (!compiled.text) return null;
  const rows: [string, string][] = [
    ["As drawn", compiled.text.original],
    ["Normalized", compiled.text.normalized],
    ["PASS rail", compiled.text.passRail],
    ["FAIL rail", compiled.text.failRail],
  ];
  return (
    <dl className="space-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="rounded-md border border-border bg-surface px-3 py-2">
          <dt className="label-caps">{k}</dt>
          <dd className="mt-1 break-words font-mono text-[0.8rem]" data-testid={`expr-${k.toLowerCase().replace(/\s/g, "-")}`}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}
