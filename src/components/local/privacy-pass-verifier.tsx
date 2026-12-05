"use client";

import { FILE_LIMITS, readFileText } from "@/client/read-file";
import { useEffect, useId, useRef, useState } from "react";
import { takePresentation } from "@/client/handoff";
import { ATTRIBUTE_LABELS, DEFAULT_STATUS_MAX_AGE_MS, type PresentationReport } from "@/domain/privacy/disclosure";
import { buildDisclosureJsonReport, PP_LAYER_LABEL, PP_STATE_SUMMARY, renderDisclosurePdf } from "@/services/disclosure-report";
import { verifyAnyPresentationText } from "@/services/holder-binding";
import type { AnyPresentationReport } from "@/domain/privacy/holder";
import { BindingSummary, ChallengePanel, DEFAULT_VERIFIER_ID } from "./challenge-panel";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { LiveBadge } from "@/components/ui/preview";
import { ErrorState } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { downloadJson } from "@/components/verification/use-scenario-verification";
import { PrivacyLimitations } from "./privacy-pass-shared";
import { PolicyCheckPanel } from "@/components/policy/policy-check-panel";
import { evidenceFromPresentation } from "@/services/policies";
import { downloadBytes, errMsg } from "./use-local";

const OUTCOME = {
  pass: { label: "Pass", cls: "text-state-verified", icon: <Icon.Check className="size-4" /> },
  fail: { label: "Fail", cls: "text-state-invalid", icon: <Icon.Close className="size-4" /> },
  unavailable: { label: "Unavailable", cls: "text-state-indeterminate", icon: <Icon.Clock className="size-4" /> },
  skipped: { label: "Not checked", cls: "text-fg-muted", icon: <span className="text-xs">—</span> },
} as const;

const POLICY_OPTIONS = ["institution", "qualification", "graduation.year", "classification", "holder.name"];
const FRESHNESS = [
  { ms: 60 * 60 * 1000, label: "1 hour" },
  { ms: DEFAULT_STATUS_MAX_AGE_MS, label: "24 hours (default)" },
  { ms: 7 * 24 * 60 * 60 * 1000, label: "7 days" },
];
const TRUST = { trusted: "Trusted in your registry", untrusted: "In directory, not trusted", suspended: "Suspended in your registry", unknown: "Not in your directory" } as const;
const STATUS_SOURCE = {
  attestation: "Issuer-signed status attestation (in the presentation)",
  "issuer-records": "The issuer's own records in this browser",
  "revocation-record": "Signed revocation record",
  none: "No current evidence",
} as const;

/**
 * Verifier workspace for PrivacyPass presentations. Imports a file or pasted
 * JSON, checks every layer independently, and shows the Merkle proof steps.
 */
export function PrivacyPassVerifier() {
  const toast = useToast();
  const fileId = useId();
  const textId = useId();
  const freshId = useId();
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [required, setRequired] = useState<string[]>([]);
  const [maxAge, setMaxAge] = useState(DEFAULT_STATUS_MAX_AGE_MS);
  const [report, setReport] = useState<AnyPresentationReport | null>(null);
  const [verifierId, setVerifierId] = useState(DEFAULT_VERIFIER_ID);
  const [requireBinding, setRequireBinding] = useState(false);
  const [tab, setTab] = useState("evidence");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handed = takePresentation();
    if (handed === null) return;
    queueMicrotask(() => {
      setText(handed);
      setSource("Handed over from the PrivacyPass holder screen");
    });
  }, []);

  async function verify() {
    setBusy(true);
    setErr(null);
    setReport(null);
    try {
      setReport(await verifyAnyPresentationText(text, { requiredAttributes: required, maxStatusAgeMs: maxAge, verifierId: verifierId || undefined, requireHolderBinding: requireBinding }));
      setTab("evidence");
      // On narrow screens the result sits below the form: bring it into view (no animation).
      requestAnimationFrame(() => {
        const el = resultRef.current;
        if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ block: "start" });
      });
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function download(kind: "json" | "pdf") {
    const r = report;
    if (!r) return;
    try {
      const json = buildDisclosureJsonReport(r);
      const base = `veridocs-disclosure-report-${json.id.slice(-8)}`;
      if (kind === "json") downloadJson(`${base}.json`, json);
      else downloadBytes(`${base}.pdf`, await renderDisclosurePdf(json), "application/pdf");
      toast(kind === "json" ? "JSON evidence downloaded" : "PDF report downloaded");
    } catch (e) {
      toast(errMsg(e), "error");
    }
  }

  const drop = "flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border-strong bg-surface px-4 py-5 text-center hover:bg-surface-muted";

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <div className="min-w-0 space-y-4">
        <label htmlFor={fileId} className={drop}>
          <Icon.Upload className="size-6 text-brand-text" />
          <span className="font-medium">{source || "Choose a presentation (.json)"}</span>
          <span className="text-xs text-fg-muted">Read locally, never uploaded · max 512 KB</span>
          <input
            id={fileId}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const text = await readFileText(f, FILE_LIMITS.presentation);
                setSource(f.name);
                setText(text);
                setReport(null);
              } catch (err) {
                toast(err instanceof Error ? err.message : "Could not read the file", "error");
              }
            }}
          />
        </label>
        <div>
          <label htmlFor={textId} className="text-sm font-medium">
            Presentation JSON
          </label>
          <textarea
            id={textId}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setReport(null);
            }}
            rows={8}
            spellCheck={false}
            placeholder='{"format":"veridocs-sd-presentation/1", …}'
            className="mt-1 w-full rounded-md border border-border-strong bg-surface-raised p-3 font-mono text-base sm:text-xs"
          />
        </div>

        <fieldset className="min-w-0 rounded-lg border border-border bg-surface-raised p-4">
          <legend className="px-1 text-sm font-medium">Verifier policy</legend>
          <p className="text-xs text-fg-muted">Required attributes are reported separately and never change the verification state.</p>
          <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
            {POLICY_OPTIONS.map((n) => (
              <label key={n} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={required.includes(n)} onChange={() => setRequired((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]))} />
                Require {ATTRIBUTE_LABELS[n]}
              </label>
            ))}
          </div>
          <label htmlFor={freshId} className="mt-3 block text-sm font-medium">
            Revocation evidence must be newer than
          </label>
          <select id={freshId} value={maxAge} onChange={(e) => setMaxAge(Number(e.target.value))} className="mt-1 h-11 w-full rounded-md border border-border-strong bg-surface-raised px-3 text-base sm:text-sm">
            {FRESHNESS.map((f) => (
              <option key={f.ms} value={f.ms}>
                {f.label}
              </option>
            ))}
          </select>
        </fieldset>

        <ChallengePanel verifierId={verifierId} setVerifierId={setVerifierId} requireBinding={requireBinding} setRequireBinding={setRequireBinding} />

        <Button size="lg" className="w-full" disabled={busy || text.trim().length === 0} onClick={() => void verify()}>
          <Icon.Verify className="size-5" /> {busy ? "Verifying…" : "Verify presentation"}
        </Button>
        {err ? <ErrorState title="Verification failed to run">{err}</ErrorState> : null}
        <PrivacyLimitations title="What a valid result does and does not prove" />
      </div>

      <div ref={resultRef} className="min-w-0 scroll-mt-20">
        {report ? (
          <Result report={report} tab={tab} setTab={setTab} onDownload={download} />
        ) : (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-surface p-6 text-center">
            <Icon.Privacy className="size-8 text-fg-subtle" />
            <p className="mt-3 font-medium">No presentation checked yet</p>
            <p className="mt-1 max-w-sm text-sm text-fg-muted">Import a PrivacyPass presentation. Each disclosed attribute is checked against the issuer-signed Merkle root, independently of the others.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Result({ report, tab, setTab, onDownload }: { report: AnyPresentationReport; tab: string; setTab: (t: string) => void; onDownload: (k: "json" | "pdf") => void }) {
  const c = report.presentation?.commitment;
  return (
    <div className="space-y-4" data-testid="pp-report" data-state={report.state}>
      <div aria-live="polite" aria-atomic="true" className="rounded-lg border border-border bg-surface-raised p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <VerificationStateBadge state={report.state} size="lg" />
          <LiveBadge />
        </div>
        <p className="mt-3 text-sm leading-relaxed text-fg-muted">{PP_STATE_SUMMARY[report.state]}</p>
        <p className="mt-2 digest text-fg-subtle">Checked at {report.checkedAt}</p>
      </div>
      <BindingSummary report={report} />

      <section aria-labelledby="pp-disclosed-title" className="rounded-lg border border-border bg-surface-raised">
        <h2 id="pp-disclosed-title" className="border-b border-border px-4 py-3 font-medium">
          Disclosed attributes{" "}
          <span className="text-sm font-normal text-fg-muted">
            ({report.disclosed.length} shown{report.withheldCount !== undefined ? `, ${report.withheldCount} withheld` : ""})
          </span>
        </h2>
        {report.disclosed.length === 0 ? (
          <p className="px-4 py-3 text-sm text-fg-muted">No attribute could be read from this presentation.</p>
        ) : (
          <ul className="divide-y divide-border" aria-label="Disclosed attributes">
            {report.disclosed.map((d) => (
              <li key={d.index} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="text-sm text-fg-muted">{d.label}</p>
                  <p className="break-words font-medium">{d.value}</p>
                </div>
                <p className={`flex shrink-0 items-center gap-1 text-xs font-semibold uppercase tracking-wider ${d.inclusion.ok ? "text-state-verified" : "text-state-invalid"}`}>
                  {d.inclusion.ok ? <Icon.Check className="size-4" /> : <Icon.Close className="size-4" />}
                  {d.inclusion.ok ? "In signed root" : "Not in signed root"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {report.policy ? (
        <div role="note" className={`rounded-lg border p-4 text-sm ${report.policy.satisfied ? "border-state-verified/40" : "border-state-expired/40"} bg-surface-raised`}>
          <p className="font-medium">Verifier policy: {report.policy.satisfied ? "all required attributes disclosed" : "required attributes missing"}</p>
          <p className="mt-1 text-fg-muted">
            {report.policy.satisfied ? `Required: ${report.policy.required.map((n) => ATTRIBUTE_LABELS[n] ?? n).join(", ")}.` : `Missing: ${report.policy.missing.map((n) => ATTRIBUTE_LABELS[n] ?? n).join(", ")}.`} Reported separately; the verification state above is unchanged.
          </p>
        </div>
      ) : null}

      <Tabs
        label="Presentation result views"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "evidence", label: "Evidence checks" },
          { id: "proof", label: "Proof inspection" },
          { id: "raw", label: "Raw JSON" },
        ]}
      >
        {(active) =>
          active === "evidence" ? (
            <div className="space-y-4 pt-4">
              <ol className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-raised" aria-label="Presentation evidence">
                {report.results.map((r) => {
                  const o = OUTCOME[r.outcome];
                  return (
                    <li key={r.layer}>
                      <details className="group" open={r.outcome !== "pass"}>
                        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-surface-muted/50">
                          <span className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-muted ${o.cls}`}>{o.icon}</span>
                          <span className="min-w-0 flex-1 text-sm font-medium">{PP_LAYER_LABEL[r.layer]}</span>
                          <span className={`text-right text-xs font-semibold uppercase tracking-wider ${o.cls}`}>{o.label}</span>
                          <Icon.ChevronRight className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-90" />
                        </summary>
                        <div className="space-y-1 px-4 pb-3 text-sm text-fg-muted sm:pl-13">
                          <p className="text-fg">{report.notes[r.layer] ?? "—"}</p>
                          <p className="digest text-fg-subtle">code: {r.code} · computed in this browser</p>
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ol>
              {report.issuer && c ? (
                <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border text-sm sm:grid-cols-2">
                  {[
                    ["Issuer", report.issuer.name],
                    ["Issuer trust", TRUST[report.issuer.trust]],
                    ["Key source", report.issuer.keySource === "directory" ? "Your directory" : report.issuer.keySource === "presentation" ? "Supplied by the presentation (not trusted by itself)" : "Not available"],
                    ["Revocation evidence", `${STATUS_SOURCE[report.status.source]}${report.status.attestation ? ` · as of ${report.status.attestation.asOf}` : ""}`],
                  ].map(([k, v]) => (
                    <div key={k} className="bg-surface-raised p-3.5">
                      <dt className="label-caps">{k}</dt>
                      <dd className="mt-1 break-words">{v}</dd>
                    </div>
                  ))}
                  <div className="bg-surface-raised p-3.5 sm:col-span-2">
                    <dt className="label-caps">Commitment root (signed)</dt>
                    <dd className="mt-1 digest break-all">{c.root}</dd>
                  </div>
                  <div className="bg-surface-raised p-3.5 sm:col-span-2">
                    <dt className="label-caps">Credential id · key thumbprint</dt>
                    <dd className="mt-1 digest break-all">{c.credentialId}</dd>
                    <dd className="digest break-all">{report.issuer.thumbprint}</dd>
                  </div>
                </dl>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => onDownload("pdf")}>
                  <Icon.Report className="size-4" /> Download PDF report
                </Button>
                <Button variant="ghost" onClick={() => onDownload("json")}>
                  Download JSON evidence
                </Button>
              </div>
            </div>
          ) : active === "proof" ? (
            <ProofInspection report={report} />
          ) : (
            <pre className="mt-4 max-h-[32rem] overflow-auto rounded-lg border border-border bg-surface-raised p-4 text-xs leading-relaxed">
              <code>{report.presentation ? JSON.stringify(report.presentation, null, 2) : "The presentation could not be parsed."}</code>
            </pre>
          )
        }
      </Tabs>

      <PolicyCheckPanel key={report.checkedAt} evidence={evidenceFromPresentation(report)} label={`PrivacyPass presentation from ${report.presentation?.commitment.issuer.name ?? "unknown issuer"}`} credentialId={report.presentation?.commitment.credentialId} defaultPolicy="privacypass-attributes" />
    </div>
  );
}

/** Step-by-step RFC 9162 inclusion proof for every disclosed attribute. */
function ProofInspection({ report }: { report: PresentationReport }) {
  const c = report.presentation?.commitment;
  if (!c || report.disclosed.length === 0) return <p className="pt-4 text-sm text-fg-muted">There is no proof to inspect: the presentation could not be read.</p>;
  return (
    <section aria-labelledby="pp-proof-title" className="space-y-4 pt-4">
      <div>
        <h2 id="pp-proof-title" className="font-medium">Proof inspection</h2>
        <p className="mt-1 text-sm text-fg-muted">
          Each leaf is SHA-256(0x00 ‖ JCS[&quot;veridocs-sd/1&quot;, salt, name, value]). Each step is SHA-256(0x01 ‖ left ‖ right). The last result must equal the root the issuer signed ({c.leafCount}-leaf tree, RFC 9162).
        </p>
      </div>
      {report.disclosed.map((d) => (
        <article key={d.index} className="min-w-0 rounded-lg border border-border bg-surface-raised p-4" aria-label={`Inclusion proof for ${d.label}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">
              {d.label} <span className="text-sm font-normal text-fg-muted">· leaf {d.index}</span>
            </h3>
            <span className={`flex items-center gap-1 text-xs font-semibold uppercase tracking-wider ${d.inclusion.ok ? "text-state-verified" : "text-state-invalid"}`}>
              {d.inclusion.ok ? <Icon.Check className="size-4" /> : <Icon.Close className="size-4" />}
              {d.inclusion.ok ? "Proof valid" : `Proof invalid (${d.inclusion.failure})`}
            </span>
          </div>
          <dl className="mt-3 space-y-2 text-xs">
            <div>
              <dt className="label-caps">Leaf data (canonical)</dt>
              <dd className="digest break-all">{d.leafData}</dd>
            </div>
            <div>
              <dt className="label-caps">Leaf hash</dt>
              <dd className="digest break-all">{d.inclusion.leafHash}</dd>
            </div>
          </dl>
          {d.inclusion.steps.length > 0 ? (
            <ol className="mt-3 space-y-2 border-l border-border pl-4 text-xs">
              {d.inclusion.steps.map((s, i) => (
                <li key={i}>
                  <p className="font-medium">
                    Step {i + 1}: sibling on the {s.siblingSide}
                  </p>
                  <p className="digest break-all text-fg-muted">sibling {s.sibling}</p>
                  <p className="digest break-all">= {s.result}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-xs text-fg-muted">Single-leaf tree: the leaf hash is the root.</p>
          )}
          <dl className="mt-3 grid grid-cols-1 gap-1 text-xs">
            <div>
              <dt className="label-caps">Computed root</dt>
              <dd className={`digest break-all ${d.inclusion.ok ? "" : "text-state-invalid"}`}>{d.inclusion.computedRoot ?? "— (path has the wrong shape)"}</dd>
            </div>
            <div>
              <dt className="label-caps">Signed root</dt>
              <dd className="digest break-all">{c.root}</dd>
            </div>
          </dl>
        </article>
      ))}
    </section>
  );
}
