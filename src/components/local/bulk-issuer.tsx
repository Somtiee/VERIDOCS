"use client";

import { FILE_LIMITS, readFileText } from "@/client/read-file";
import { useId, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { EmptyState, ErrorState, LoadingState, SuccessState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { TEMPLATES } from "@/domain/credential/templates";
import { encodeCsv } from "@/lib/csv";
import type { TemplateId } from "@/domain/credential/schema";
import { exampleCsv, parseBatchIssueCsv, runBatchIssue, type BatchIssueResult, type IssueRow } from "@/services/batch";
import { directory } from "@/services/issuers";
import { downloadBytes, errMsg, useLocal } from "./use-local";

/** Batch issuance from CSV fixtures. Each row is signed individually. */
export function BulkIssuer() {
  const id = useId();
  const toast = useToast();
  const { data, loading, error } = useLocal(() => directory());
  const [template, setTemplate] = useState<TemplateId>("university-degree");
  const [issuer, setIssuer] = useState("");
  const [csvText, setCsvText] = useState("");
  const [parsed, setParsed] = useState<{ rows: IssueRow[]; errors: { row: number; message: string }[] } | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<BatchIssueResult[] | null>(null);

  if (loading) return <LoadingState label="Loading issuers" />;
  if (error) return <ErrorState title="Local storage is unavailable">{error}</ErrorState>;
  const signers = data!.entries.filter((e) => e.origin === "local");
  if (signers.length === 0)
    return (
      <EmptyState title="No signing keys in this browser" icon={<Icon.Issuers className="size-6" />} action={<ButtonLink href="/app/issuers">Set up an issuer</ButtonLink>}>
        Generate a P-256 key for a fictional organisation first.
      </EmptyState>
    );
  const issuerTp = issuer || signers[0].thumbprint;

  async function parse(text: string) {
    setParseError(null);
    setParsed(null);
    setResults(null);
    if (!text.trim()) return;
    try {
      const p = await parseBatchIssueCsv(text, template);
      setParsed(p);
    } catch (e) {
      setParseError(errMsg(e));
    }
  }

  async function run() {
    if (!parsed || parsed.rows.length === 0) return;
    setResults(null);
    setProgress({ done: 0, total: parsed.rows.length });
    try {
      const r = await runBatchIssue(parsed.rows, { template, issuerThumbprint: issuerTp, onProgress: (done, total) => setProgress({ done, total }) });
      setResults(r);
      const ok = r.filter((x) => x.ok).length;
      toast(`Issued ${ok} of ${r.length} credential${r.length === 1 ? "" : "s"}`);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setProgress(null);
    }
  }

  function exampleDownload() {
    const name = `veridocs-batch-${template}.csv`;
    downloadBytes(name, new TextEncoder().encode(exampleCsv(template)), "text/csv");
  }

  function exportResults() {
    if (!results) return;
    // Through src/lib/csv.ts: quoting and the formula-injection guard are never hand-rolled.
    const csv = encodeCsv(
      ["row", "ok", "credential_id", "reference", "error"],
      results.map((r) => ({ row: r.row, ok: r.ok, credential_id: r.credentialId ?? "", reference: r.reference ?? "", error: r.error ?? "" })),
    );
    downloadBytes(`veridocs-batch-results-${new Date().toISOString().slice(0, 10)}.csv`, new TextEncoder().encode(csv), "text/csv");
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Template
          <select
            value={template}
            onChange={(e) => {
              setTemplate(e.target.value as TemplateId);
              setParsed(null);
              setResults(null);
            }}
            className="mt-1 h-11 w-full rounded-md border border-border-strong bg-surface-raised px-3 text-sm"
          >
            {TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Signing key
          <select value={issuerTp} onChange={(e) => setIssuer(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-border-strong bg-surface-raised px-3 text-sm">
            {signers.map((s) => (
              <option key={s.thumbprint} value={s.thumbprint}>
                {s.name} · {s.thumbprint.slice(0, 10)}… · {s.trust}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div>
        <label htmlFor={id} className="text-sm font-medium">
          CSV (RFC 4180; one credential per row)
        </label>
        <textarea
          id={id}
          value={csvText}
          onChange={(e) => {
            setCsvText(e.target.value);
            void parse(e.target.value);
          }}
          rows={8}
          spellCheck={false}
          className="mt-1 w-full rounded-md border border-border-strong bg-surface-raised p-3 font-mono text-xs"
          placeholder={exampleCsv(template).slice(0, 200) + "…"}
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border-strong bg-surface px-3 text-sm font-medium hover:bg-surface-muted">
            <Icon.Upload className="size-4" /> Load CSV
            <input
              type="file"
              accept="text/csv,.csv"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                let t: string;
                try {
                  t = await readFileText(f, FILE_LIMITS.csv);
                } catch (err) {
                  toast(err instanceof Error ? err.message : "Could not read the file", "error");
                  return;
                }
                setCsvText(t);
                await parse(t);
              }}
            />
          </label>
          <Button variant="ghost" onClick={exampleDownload}>Download example CSV</Button>
        </div>
      </div>

      {parseError ? <ErrorState title="CSV could not be parsed">{parseError}</ErrorState> : null}
      {parsed ? (
        <div className="space-y-2">
          <p className="text-sm">
            <strong>{parsed.rows.length}</strong> row(s) ready, <strong className="text-state-invalid">{parsed.errors.length}</strong> error(s).
          </p>
          {parsed.errors.length > 0 ? (
            <details className="rounded-md border border-border bg-surface-raised p-3 text-sm">
              <summary className="cursor-pointer font-medium">Show row errors</summary>
              <ul className="mt-2 space-y-1 text-fg-muted">
                {parsed.errors.map((e) => (
                  <li key={e.row}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <Button disabled={parsed.rows.length === 0 || !!progress} onClick={run}>
            <Icon.Issue className="size-4" /> {progress ? `Issuing ${progress.done}/${progress.total}…` : `Sign & issue ${parsed.rows.length} credential${parsed.rows.length === 1 ? "" : "s"}`}
          </Button>
        </div>
      ) : null}

      {results ? (
        <div className="space-y-3" aria-live="polite">
          <SuccessState title={`Issued ${results.filter((r) => r.ok).length} of ${results.length}`}>Each signed with ECDSA P-256 and stored in this browser.</SuccessState>
          <div className="overflow-hidden rounded-lg border border-border bg-surface-raised">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border">
                <tr>
                  <th className="px-3 py-2 label-caps">Row</th>
                  <th className="px-3 py-2 label-caps">Outcome</th>
                  <th className="px-3 py-2 label-caps">Credential id / error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {results.map((r) => (
                  <tr key={r.row}>
                    <td className="px-3 py-2 tabular-nums">{r.row}</td>
                    <td className={`px-3 py-2 font-semibold ${r.ok ? "text-state-verified" : "text-state-invalid"}`}>{r.ok ? "Issued" : "Error"}</td>
                    <td className="px-3 py-2 digest">{r.ok ? r.credentialId : r.error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button variant="secondary" onClick={exportResults}>Export results as CSV</Button>
        </div>
      ) : null}
    </div>
  );
}
