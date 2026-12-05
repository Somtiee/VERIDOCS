"use client";

import { useActiveOrg } from "@/client/active-org";
import { useState } from "react";
import { Icon } from "@/components/ui/icons";
import { formatDate } from "@/components/ui/layout";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { Segmented } from "@/components/ui/tabs";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { encodeCsv } from "@/lib/csv";
import { listActivity } from "@/services/activity";
import { Button } from "@/components/ui/button";
import { downloadBytes, useLocal } from "./use-local";

const KIND_ICON: Record<string, (p: { className?: string }) => React.ReactNode> = {
  "organization-created": Icon.Building,
  "issuer-created": Icon.Issuers,
  "issuer-imported": Icon.Issuers,
  "trust-changed": Icon.Lock,
  "credential-issued": Icon.Issue,
  "credential-revoked": Icon.Close,
  "credential-renewed": Icon.Clock,
  "credential-verified": Icon.Verify,
  "wallet-added": Icon.Wallet,
  "wallet-removed": Icon.Wallet,
  "demo-seeded": Icon.Dashboard,
  "privacypass-committed": Icon.Privacy,
  "presentation-created": Icon.Privacy,
  "presentation-verified": Icon.Verify,
};

const LABELS: Record<string, string> = {
  "organization-created": "Organisation created",
  "issuer-created": "Issuer key generated",
  "issuer-imported": "Issuer key imported",
  "trust-changed": "Trust changed",
  "credential-issued": "Credential issued",
  "credential-revoked": "Credential revoked",
  "credential-renewed": "Credential renewed",
  "credential-verified": "Credential verified",
  "wallet-added": "Added to wallet",
  "wallet-removed": "Removed from wallet",
  "demo-seeded": "Demo data seeded",
  "privacypass-committed": "PrivacyPass commitment signed",
  "presentation-created": "PrivacyPass presentation created",
  "presentation-verified": "PrivacyPass presentation verified",
};

type Filter = "all" | "issued" | "verified" | "revoked";

/** Real activity log, populated by issuance/trust/wallet/verification services. */
export function RealActivity() {
  const orgId = useActiveOrg();
  const { data, loading, error, refresh } = useLocal(() => listActivity(500, orgId), [orgId]);
  const [filter, setFilter] = useState<Filter>("all");

  if (loading) return <LoadingState label="Loading activity" />;
  if (error) return <ErrorState title="Local storage is unavailable">{error}</ErrorState>;
  const items = data?.items ?? [];
  const filtered = items.filter((e) => {
    if (filter === "all") return true;
    if (filter === "issued") return e.kind === "credential-issued" || e.kind === "credential-renewed";
    if (filter === "verified") return e.kind === "credential-verified" || e.kind === "presentation-verified";
    if (filter === "revoked") return e.kind === "credential-revoked";
    return true;
  });

  function exportCsv() {
    const rows = items.map((e) => ({
      at: e.at,
      kind: e.kind,
      actor: e.actor,
      outcome: e.outcome ?? "",
      credential_id: e.refs?.credentialId ?? "",
      issuer_thumbprint: e.refs?.issuerThumbprint ?? "",
      summary: e.summary,
    }));
    const csv = encodeCsv(["at", "kind", "actor", "outcome", "credential_id", "issuer_thumbprint", "summary"], rows);
    downloadBytes(`veridocs-activity-${new Date().toISOString().slice(0, 10)}.csv`, new TextEncoder().encode(csv), "text/csv");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="scrollbar-none -mx-1 max-w-full relative overflow-x-auto px-1">
          <Segmented
            label="Filter"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All" },
              { value: "issued", label: "Issuance" },
              { value: "verified", label: "Verification" },
              { value: "revoked", label: "Revocations" },
            ]}
          />
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={refresh}>Refresh</Button>
          <Button size="sm" variant="secondary" disabled={items.length === 0} onClick={exportCsv}>Export CSV</Button>
        </div>
      </div>
      {filtered.length === 0 ? (
        <EmptyState title="No activity yet" icon={<Icon.Activity className="size-6" />}>
          Issue, verify or revoke a credential to see events appear here.
        </EmptyState>
      ) : (
        <ol className="relative space-y-3 border-l border-border pl-5">
          {filtered.map((e) => {
            const I = KIND_ICON[e.kind] ?? Icon.Activity;
            return (
              <li key={e.id} className="relative">
                <span aria-hidden="true" className="absolute -left-[1.7rem] top-1 inline-flex size-6 items-center justify-center rounded-full border border-border bg-surface text-brand-text">
                  <I className="size-3.5" />
                </span>
                <div className="rounded-lg border border-border bg-surface-raised p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{LABELS[e.kind] ?? e.kind}</p>
                    <time dateTime={e.at} className="digest text-fg-subtle">
                      {formatDate(e.at)} · {e.at.slice(11, 16)} UTC
                    </time>
                  </div>
                  <p className="mt-1 break-words text-sm text-fg-muted">{e.summary}</p>
                  {e.outcome ? (
                    <div className="mt-2">
                      <VerificationStateBadge state={e.outcome} size="sm" />
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
