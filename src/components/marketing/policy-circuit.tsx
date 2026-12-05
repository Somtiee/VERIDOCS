"use client";

import { useState } from "react";
import { evaluate, nandCost } from "@/domain/policy/expression";
import { PREDICATE_LABELS, policyById, type PredicateKey } from "@/data/demo";
import { PreviewBadge } from "@/components/ui/preview";

const POLICY = policyById("admissions-postgrad")!;
// Fixed drawing for: AND(T, R, OR(D, AND(W, C)))
const INPUTS: { key: PredicateKey; letter: string; y: number }[] = [
  { key: "issuerTrusted", letter: "T", y: 40 },
  { key: "notRevoked", letter: "R", y: 85 },
  { key: "isDegree", letter: "D", y: 150 },
  { key: "awardedWithin5y", letter: "W", y: 205 },
  { key: "fieldComputing", letter: "C", y: 250 },
];

function AndGate({ x, y, on, label }: { x: number; y: number; on: boolean; label: string }) {
  return (
    <g>
      <path
        d={`M${x} ${y - 24}h26a24 24 0 0 1 0 48h-26z`}
        className={on ? "fill-brand-soft stroke-brand" : "fill-surface stroke-border-strong"}
        strokeWidth="2"
      />
      <text x={x + 22} y={y + 4} textAnchor="middle" className="fill-fg font-mono text-[11px]">
        {label}
      </text>
    </g>
  );
}

function OrGate({ x, y, on }: { x: number; y: number; on: boolean }) {
  return (
    <g>
      <path
        d={`M${x} ${y - 24}q14 24 0 48q34 0 50-24q-16-24-50-24z`}
        className={on ? "fill-brand-soft stroke-brand" : "fill-surface stroke-border-strong"}
        strokeWidth="2"
      />
      <text x={x + 24} y={y + 4} textAnchor="middle" className="fill-fg font-mono text-[11px]">
        OR
      </text>
    </g>
  );
}

const wire = (on: boolean) => (on ? "stroke-brand" : "stroke-border-strong");

/** Live boolean evaluation of a demo policy, drawn as a gate diagram. */
export function PolicyCircuit() {
  const [inputs, setInputs] = useState<Record<PredicateKey, boolean>>({
    issuerTrusted: true,
    notExpired: true,
    notRevoked: true,
    isDegree: false,
    levelBachelorPlus: true,
    fieldComputing: true,
    awardedWithin5y: true,
  });
  const v = (k: PredicateKey) => inputs[k];
  const and1 = v("awardedWithin5y") && v("fieldComputing");
  const or1 = v("isDegree") || and1;
  const out = evaluate(POLICY.expression, inputs);
  const consistent = out === (v("issuerTrusted") && v("notRevoked") && or1);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,18rem)_1fr]">
      <fieldset className="min-w-0 rounded-lg border border-border bg-surface p-5">
        <legend className="px-1 label-caps">Inputs from verification</legend>
        <ul className="mt-1 space-y-1.5">
          {INPUTS.map((i) => (
            <li key={i.key}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-surface-muted">
                <input
                  type="checkbox"
                  role="switch"
                  className="size-4 accent-[var(--brand)]"
                  checked={inputs[i.key]}
                  onChange={() => setInputs((s) => ({ ...s, [i.key]: !s[i.key] }))}
                />
                <span className="inline-flex size-6 items-center justify-center rounded-md bg-surface-muted font-mono text-xs font-semibold">{i.letter}</span>
                <span className="text-sm">{PREDICATE_LABELS[i.key]}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{POLICY.name}</p>
          <PreviewBadge label="Illustration" />
        </div>
        <svg viewBox="0 0 640 290" className="mt-3 w-full" role="img" aria-label={`Policy circuit. Output: ${out ? "pass" : "fail"}`}>
          {INPUTS.map((i) => (
            <g key={i.key}>
              <circle cx="24" cy={i.y} r="14" className={v(i.key) ? "fill-brand" : "fill-surface-muted"} />
              <text x="24" y={i.y + 4} textAnchor="middle" className={`font-mono text-[12px] font-semibold ${v(i.key) ? "fill-brand-fg" : "fill-fg-muted"}`}>
                {i.letter}
              </text>
            </g>
          ))}
          {/* W, C -> AND1 */}
          <path d="M38 205H150V215H176" fill="none" strokeWidth="2.5" className={wire(v("awardedWithin5y"))} />
          <path d="M38 250H150V239H176" fill="none" strokeWidth="2.5" className={wire(v("fieldComputing"))} />
          <AndGate x={176} y={227} on={and1} label="AND" />
          {/* D, AND1 -> OR */}
          <path d="M38 150H320V158H332" fill="none" strokeWidth="2.5" className={wire(v("isDegree"))} />
          <path d="M226 227H300V182H334" fill="none" strokeWidth="2.5" className={wire(and1)} />
          <OrGate x={330} y={170} on={or1} />
          {/* T, R, OR -> AND2 */}
          <path d="M38 40H440V72H470" fill="none" strokeWidth="2.5" className={wire(v("issuerTrusted"))} />
          <path d="M38 85H470" fill="none" strokeWidth="2.5" className={wire(v("notRevoked"))} />
          <path d="M380 170H440V98H470" fill="none" strokeWidth="2.5" className={wire(or1)} />
          <AndGate x={470} y={85} on={out} label="AND" />
          <path d="M520 85H572" fill="none" strokeWidth="2.5" className={wire(out)} />
          <circle cx="596" cy="85" r="22" className={out ? "fill-state-verified" : "fill-state-invalid"} />
          <text x="596" y="90" textAnchor="middle" className="fill-surface font-mono text-[12px] font-bold">
            {out ? "PASS" : "FAIL"}
          </text>
        </svg>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm" aria-live="polite">
          <p>
            Policy result:{" "}
            <strong className={out ? "text-state-verified" : "text-state-invalid"}>{out ? "Pass" : "Fail"}</strong>
            <span className="sr-only">{consistent ? "" : " (diagram mismatch)"}</span>
          </p>
          <p className="font-mono text-xs text-fg-muted">≈ {nandCost(POLICY.expression)} NAND gates when compiled</p>
        </div>
        <p className="mt-2 text-xs text-fg-muted">
          Policy compliance is reported separately from the verification state. A circuit evaluates booleans from the
          verification engine; it is not a cryptographic proof.
        </p>
      </div>
    </div>
  );
}
