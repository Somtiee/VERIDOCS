"use client";

import { useMemo, useState } from "react";
import { PREDICATE_LABELS, policyById, type PredicateKey } from "@/data/demo";
import { evaluate, type Expr, predicates } from "@/domain/policy/expression";
import { compileToNand, simulateNand } from "@/domain/policy/nand";
import { LiveBadge } from "@/components/ui/preview";

const POLICY = policyById("admissions-postgrad")!;
const KEYS = predicates(POLICY.expression);
const LETTER: Partial<Record<PredicateKey, string>> = { issuerTrusted: "T", notRevoked: "R", isDegree: "D", awardedWithin5y: "W", fieldComputing: "C" };

function Formula({ e, v }: { e: Expr<PredicateKey>; v: Record<PredicateKey, boolean> }): React.ReactNode {
  if (e.op === "PRED")
    return (
      <span className={`rounded px-1 font-semibold ${v[e.key] ? "bg-brand-soft text-brand-text" : "bg-state-invalid/10 text-state-invalid"}`} title={PREDICATE_LABELS[e.key]}>
        {LETTER[e.key] ?? e.key}
      </span>
    );
  if (e.op === "NOT")
    return (
      <>
        ¬<Formula e={e.arg} v={v} />
      </>
    );
  return (
    <span className="whitespace-normal">
      (
      {e.args.map((a, i) => (
        <span key={i}>
          {i > 0 ? <span className="px-1 text-fg-muted">{e.op === "AND" ? "∧" : "∨"}</span> : null}
          <Formula e={a} v={v} />
        </span>
      ))}
      )
    </span>
  );
}

const sig = (n: number, inputs: PredicateKey[]) => (n === 0 ? "0" : n === 1 ? "1" : n < 2 + inputs.length ? LETTER[inputs[n - 2]] ?? `x${n}` : `g${n}`);

/** Conditions → Boolean expression → NAND circuit, all computed live with the real compiler. */
export function PolicyPipeline() {
  const [values, setValues] = useState<Record<PredicateKey, boolean>>(() => Object.fromEntries(Object.keys(PREDICATE_LABELS).map((k) => [k, k !== "isDegree"])) as Record<PredicateKey, boolean>);
  const circuit = useMemo(() => compileToNand(POLICY.expression, KEYS), []);
  const signals = simulateNand(circuit, values);
  const out = evaluate(POLICY.expression, values);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[17rem_minmax(0,1fr)_minmax(0,1.1fr)]">
      <fieldset className="min-w-0 rounded-lg border border-border bg-surface-raised p-4">
        <legend className="px-1 label-caps">1 · Conditions</legend>
        <ul className="space-y-1">
          {KEYS.map((k) => (
            <li key={k}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 text-sm hover:bg-surface-muted">
                <input type="checkbox" role="switch" className="size-4 accent-[var(--brand)]" checked={values[k]} onChange={() => setValues((s) => ({ ...s, [k]: !s[k] }))} />
                <span className="inline-flex size-6 items-center justify-center rounded bg-surface-muted text-xs font-bold">{LETTER[k]}</span>
                {PREDICATE_LABELS[k]}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="min-w-0 rounded-lg border border-border bg-surface-raised p-4">
        <p className="label-caps">2 · Boolean expression</p>
        <p className="mt-1 text-sm text-fg-muted">{POLICY.name}</p>
        <p className="mt-4 break-words font-mono text-base leading-loose" aria-label="Policy formula">
          <Formula e={POLICY.expression} v={values} />
        </p>
        <dl className="mt-4 grid grid-cols-1 gap-1 text-xs text-fg-muted sm:grid-cols-2">
          {KEYS.map((k) => (
            <div key={k} className="flex gap-2">
              <dt className="w-4 font-bold text-fg">{LETTER[k]}</dt>
              <dd>{PREDICATE_LABELS[k]}</dd>
            </div>
          ))}
          <div className="flex gap-2 sm:col-span-2">
            <dt className="w-4 font-bold text-fg">∧ ∨</dt>
            <dd className="pl-2">AND, OR</dd>
          </div>
        </dl>
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4" aria-live="polite">
          <span className="text-sm">Policy result</span>
          <span className={`inline-flex min-h-9 items-center rounded-md px-3 text-sm font-bold ${out ? "bg-state-verified text-surface" : "bg-state-invalid text-surface"}`}>{out ? "PASS" : "FAIL"}</span>
        </div>
      </div>

      <div className="min-w-0 rounded-lg border border-border bg-surface-raised p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="label-caps">3 · NAND circuit · {circuit.gates.length} gates</p>
          <LiveBadge />
        </div>
        <ol tabIndex={0} className="mt-3 max-h-72 space-y-1 overflow-y-auto pr-1 font-mono text-xs" aria-label="Compiled NAND gates">
          {circuit.gates.map((g) => (
            <li key={g.out} className={`flex items-center gap-2 rounded px-2 py-1.5 ${g.out === circuit.output ? "bg-gold-soft" : "bg-surface-muted/60"}`}>
              <span className="w-8 text-fg-muted">g{g.out}</span>
              <span className="flex-1">
                NAND({sig(g.a, KEYS)}, {sig(g.b, KEYS)})
              </span>
              <span className="text-[0.65rem] text-fg-muted">{g.origin}</span>
              <span className={`inline-flex size-5 items-center justify-center rounded font-bold ${signals[g.out] ? "bg-brand text-brand-fg" : "bg-surface-sunken text-fg-muted"}`}>{signals[g.out] ? 1 : 0}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-fg-muted">Compiled by the VERIDOCS NAND compiler and checked against the expression evaluator. Illustration; the full PolicyEngine with TAP-02 netlist export is in the app.</p>
      </div>
    </div>
  );
}
