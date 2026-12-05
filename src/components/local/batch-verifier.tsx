"use client";

import { FILE_LIMITS, readFileText } from "@/client/read-file";
import { useId, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { encodeCsv } from "@/lib/csv";
import { batchVerifyText, summariseBatch, type BatchItem } from "@/services/batch";
import { recordVerification } from "@/services/verify";
import { ReportActions } from "./report-actions";
import { downloadBytes, errMsg } from "./use-local";

const EXAMPLE = [
  "# Paste one credential id, QR reference or JSON per line.",
  "# Or paste a JSON array like [package, package, …].",
  "",
].join("\n");

/** Batch verification: credential ids, references, JSON credentials or packages. */
export function BatchVerifier() {
  const id = useId();
  const toast = useToast();
  const [text, setText] = useState("");
  const [items, setItems] = useState<BatchItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    const trimmed = text
      .split("\n")
      .filter((l) => !l.startsWith("#"))
      .join("\n")
      .trim();
    if (!trimmed) {
      setError("Paste or upload at least one item first.");
      return;
    }
    setBusy(true);
    setError(null);
    setItems(null);
    try {
      const out = await batchVerifyText(trimmed, new Date());
      setItems(out);
      // Log each real verification (skip rows with errors).
      for (const it of out) if (it.report && it.report.credential) await recordVerification(it.report, it.label);
      toast(`Verified ${out.length} item${out.length === 1 ? "" : "s"}`);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  function exportCsv() {
    if (!items) return;
    const rows = items.map((it) => ({
      input: it.label,
      source: it.source,
      state: it.error ? "ERROR" : it.report?.state ?? "",
      issuer: it.report?.issuer?.name ?? "",
      issuer_trust: it.report?.issuer?.trust ?? "",
      credential_id: it.report?.credential?.id ?? "",
      detail: it.error ?? it.report?.notes.structure ?? "",
    }));
    const csv = encodeCsv(["input", "source", "state", "issuer", "issuer_trust", "credential_id", "detail"], rows);
    downloadBytes(`veridocs-batch-results-${new Date().toISOString().slice(0, 10)}.csv`, new TextEncoder().encode(csv), "text/csv");
  }

  const counts = items ? summariseBatch(items) : null;

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={id} className="text-sm font-medium">
          Items to verify
        </label>
        <textarea
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          spellCheck={false}
          placeholder={EXAMPLE}
          className="mt-1 w-full rounded-md border border-border-strong bg-surface-raised p-3 font-mono text-xs"
          aria-describedby={`${id}-hint`}
        />
        <p id={`${id}-hint`} className="mt-1 text-xs text-fg-muted">One credential id, QR reference or JSON per line. Lines starting with # are ignored.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={run} disabled={busy}>
          <Icon.Verify className="size-4" /> {busy ? "Verifying…" : "Verify batch"}
        </Button>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border-strong bg-surface px-3 text-sm font-medium hover:bg-surface-muted">
          <Icon.Upload className="size-4" /> Load from file
          <input
            type="file"
            accept="text/plain,text/csv,application/json,.csv,.txt,.json"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                setText(await readFileText(f, FILE_LIMITS.csv));
              } catch (err) {
                toast(err instanceof Error ? err.message : "Could not read the file", "error");
              }
            }}
          />
        </label>
        {items ? <Button variant="secondary" onClick={exportCsv}>Export results as CSV</Button> : null}
      </div>

      {error ? <ErrorState title="Could not run the batch">{error}</ErrorState> : null}

      {items && items.length === 0 ? (
        <EmptyState title="Nothing to verify" icon={<Icon.Bulk className="size-6" />}>
          Add at least one line and try again.
        </EmptyState>
      ) : null}

      {items && counts ? (
        <div className="space-y-4">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8" aria-label="Outcome summary">
            {Object.entries(counts).map(([k, v]) => (
              <li key={k} className="rounded-md border border-border bg-surface-raised px-3 py-2 text-sm">
                <p className="label-caps">{k}</p>
                <p className="mt-1 font-display text-xl tabular-nums">{v}</p>
              </li>
            ))}
          </ul>
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-raised" aria-label="Batch results">
            {items.map((it, i) => (
              <li key={i} className="p-4">
                <details>
                  <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-3">
                    <span className="min-w-0 flex-1 text-sm font-medium">{it.label}</span>
                    <span className="label-caps">{it.source}</span>
                    {it.error ? (
                      <span className="rounded-md bg-state-invalid/10 px-2 py-0.5 text-xs font-semibold text-state-invalid">ERROR</span>
                    ) : it.report ? (
                      <VerificationStateBadge state={it.report.state} size="sm" />
                    ) : null}
                    <Icon.ChevronRight className="size-4 text-fg-muted transition-transform group-open:rotate-90" />
                  </summary>
                  <div className="mt-3 space-y-2 text-sm">
                    {it.error ? (
                      <p className="text-state-invalid">{it.error}</p>
                    ) : it.report ? (
                      <>
                        <p className="text-fg-muted">{it.report.notes.structure}</p>
                        <ul className="divide-y divide-border rounded-md border border-border">
                          {it.report.results.map((r) => (
                            <li key={r.layer} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
                              <span className="font-medium">{r.layer}</span>
                              <span className="flex-1 text-fg-muted">{it.report!.notes[r.layer]}</span>
                              <span className="font-semibold uppercase">{r.outcome}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="pt-2">
                          <ReportActions report={it.report} label={it.label} />
                        </div>
                      </>
                    ) : null}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ButtonLink href="/app/verify" variant="ghost" size="sm">
        Back to single verification
      </ButtonLink>
    </div>
  );
}
