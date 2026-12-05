"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { formatDate } from "@/components/ui/layout";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { encodeCsv } from "@/lib/csv";
import { listCredentials } from "@/repositories/db";
import { buildPackage } from "@/services/issuance";
import { verifyPackage } from "@/services/verify";
import { ReportActions } from "./report-actions";
import { downloadBytes, useLocal } from "./use-local";

/** Lists every credential issued here, re-verifies it and lets the user download its PDF/JSON report. */
export function ReportsPage() {
  const { data, loading, error } = useLocal(async () => {
    const list = await listCredentials();
    const rows = await Promise.all(
      list.items
        .sort((a, b) => b.storedAt.localeCompare(a.storedAt))
        .map(async (stored) => {
          const pkg = await buildPackage(stored, false);
          const report = await verifyPackage(pkg, stored.credential);
          return { stored, report };
        }),
    );
    return { rows, corrupted: list.corrupted.length };
  });
  const [selected, setSelected] = useState<string | null>(null);

  if (loading) return <LoadingState label="Re-verifying credentials for report generation" />;
  if (error) return <ErrorState title="Local storage is unavailable">{error}</ErrorState>;
  const { rows, corrupted } = data!;

  async function exportCsv() {
    const csv = encodeCsv(
      ["credential_id", "title", "subject", "issuer", "state", "issued", "validUntil"],
      rows.map((r) => ({
        credential_id: r.stored.id,
        title: r.stored.credential.credentialSubject.achievement.title,
        subject: r.stored.credential.credentialSubject.name,
        issuer: r.stored.credential.issuer.name,
        state: r.report.state,
        issued: r.stored.storedAt,
        validUntil: r.stored.credential.validUntil ?? "",
      })),
    );
    downloadBytes(`veridocs-reports-index-${new Date().toISOString().slice(0, 10)}.csv`, new TextEncoder().encode(csv), "text/csv");
  }

  return (
    <div className="space-y-4">
      {corrupted ? <ErrorState title="Corrupted records">{corrupted} record(s) failed validation and are not shown.</ErrorState> : null}
      {rows.length === 0 ? (
        <EmptyState title="No credentials to report on" icon={<Icon.Report className="size-6" />}>
          Issue a credential or seed the synthetic demo data from Settings.
        </EmptyState>
      ) : (
        <>
          <div className="flex items-center justify-end">
            <Button variant="secondary" onClick={exportCsv}>Export index CSV</Button>
          </div>
          <ul className="grid grid-cols-1 gap-3" aria-label="Verification reports">
            {rows.map(({ stored, report }) => {
              const isSelected = selected === stored.id;
              return (
                <li key={stored.id} className="rounded-lg border border-border bg-surface-raised p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-surface-muted text-brand-text">
                      <Icon.Credential className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{stored.credential.credentialSubject.achievement.title}</p>
                      <p className="text-sm text-fg-muted">
                        {stored.credential.credentialSubject.name} · {stored.credential.issuer.name} · issued {formatDate(stored.storedAt)}
                      </p>
                    </div>
                    <VerificationStateBadge state={report.state} size="sm" />
                    <Button size="sm" variant="ghost" onClick={() => setSelected(isSelected ? null : stored.id)} aria-expanded={isSelected}>
                      {isSelected ? "Hide downloads" : "Download report"}
                    </Button>
                  </div>
                  {isSelected ? (
                    <div className="mt-3 border-t border-border pt-3">
                      <ReportActions report={report} documentBytes={stored.document ?? undefined} label={stored.credential.credentialSubject.achievement.title} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
