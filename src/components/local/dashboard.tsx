"use client";

import { useActiveOrg } from "@/client/active-org";
import Link from "next/link";
import { BarChart, ProportionBar } from "@/components/ui/chart";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { formatDate } from "@/components/ui/layout";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { STATE_PRESENTATION, VerificationStateBadge } from "@/components/verification-state-badge";
import { snapshot } from "@/services/dashboard";
import type { VerificationState } from "@/domain/verification/status";
import { useLocal } from "./use-local";

const TRUST_LABEL = { trusted: "Trusted", untrusted: "Not trusted", suspended: "Suspended" } as const;
const TRUST_CLS: Record<string, string> = { trusted: "text-state-verified", untrusted: "text-state-untrusted", suspended: "text-state-revoked" };

const STATE_VAR: Record<string, string> = {
  VERIFIED: "var(--state-verified)",
  INVALID: "var(--state-invalid)",
  UNKNOWN: "var(--state-unknown)",
  EXPIRED: "var(--state-expired)",
  REVOKED: "var(--state-revoked)",
  UNTRUSTED_ISSUER: "var(--state-untrusted)",
  INDETERMINATE: "var(--state-indeterminate)",
};

export function LocalDashboard() {
  const orgId = useActiveOrg();
  const { data, loading, error, refresh } = useLocal(() => snapshot({ days: 14, orgId }), [orgId]);

  if (loading) return <LoadingState label="Computing dashboard from local records" />;
  if (error) return <ErrorState title="Local storage is unavailable">{error}</ErrorState>;
  const snap = data!;

  if (snap.totals.issued === 0 && snap.activity.length === 0) {
    return (
      <EmptyState
        title="No local records yet"
        icon={<Icon.Dashboard className="size-6" />}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <ButtonLink href="/app/issuers">Set up an issuer</ButtonLink>
            <ButtonLink href="/app/issue" variant="secondary">Issue a credential</ButtonLink>
          </div>
        }
      >
        The dashboard is computed from credentials, issuers and activity stored in this browser. Seed the synthetic demo data in Settings to see populated figures.
      </EmptyState>
    );
  }

  const states: VerificationState[] = ["VERIFIED", "INVALID", "UNKNOWN", "EXPIRED", "REVOKED", "UNTRUSTED_ISSUER", "INDETERMINATE"];
  const stateData = states.map((s) => ({
    label: STATE_PRESENTATION[s].label,
    value: snap.credentialsByState[s].length,
    color: STATE_VAR[s],
  }));
  const verifyData = snap.verificationByDay.map((d) => ({
    label: d.day.slice(5),
    value: Object.entries(d.counts).reduce((sum, [, n]) => sum + n, 0),
    color: STATE_VAR.VERIFIED,
  }));

  const stages = [
    ["Issued", snap.totals.issued, "All credentials"],
    ["Active (verified)", snap.totals.active, "Pass all 6 checks now"],
    ["Expired", snap.totals.expired, "Past validUntil"],
    ["Revoked", snap.totals.revoked, "Signed revocation known"],
    ["Superseded", snap.totals.superseded, "Replaced by a newer version"],
    ["Issuers (trusted / total)", `${snap.issuers.filter((i) => i.trust === "trusted").length} / ${snap.issuers.length}`, "In trust registry"],
  ] as const;

  const totalVerifs = Object.values(snap.verificationCounts).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-6">
      {snap.corrupted ? <ErrorState title="Some local records are corrupted">{snap.corrupted} record(s) failed validation and are not counted.</ErrorState> : null}

      <section aria-labelledby="totals-title">
        <h2 id="totals-title" className="sr-only">Headline totals</h2>
        <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3 xl:grid-cols-6" data-testid="dashboard-totals">
          {stages.map(([label, n, hint], i) => (
            <li key={label} className="bg-surface-raised p-4">
              <p className="label-caps">
                <span className="tabular-nums text-fg-subtle">{String(i + 1).padStart(2, "0")}</span> {label}
              </p>
              <p className="mt-2 font-display text-3xl font-medium tabular-nums">{n}</p>
              <p className="mt-0.5 text-xs text-fg-muted">{hint}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="rounded-lg border border-border bg-surface-raised p-5">
          <BarChart title="Verifications per day" caption={`Last 14 days · ${totalVerifs} total verifications logged`} unit="Verifications" data={verifyData} />
          {totalVerifs === 0 ? (
            <p className="mt-3 text-sm text-fg-muted">
              No verifications logged in this browser yet.{" "}
              <Link href="/app/verify" className="font-medium text-brand-text underline underline-offset-2">
                Verify a credential
              </Link>{" "}
              and it appears here.
            </p>
          ) : null}
        </section>
        <section className="rounded-lg border border-border bg-surface-raised p-5">
          <ProportionBar title="Credential states (now)" caption="Re-verified against the current trust registry" unit="Credentials" data={stateData} />
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section aria-labelledby="recent-title" className="rounded-lg border border-border bg-surface-raised">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 id="recent-title" className="font-medium">Recent credentials</h2>
            <Link href="/app/credentials" className="inline-flex min-h-11 items-center text-sm font-medium text-brand-text hover:underline">
              All credentials
            </Link>
          </div>
          <ul className="divide-y divide-border">
            {snap.recent.map(({ stored, state }) => (
              <li key={stored.id}>
                <Link href={`/app/credentials#open=${encodeURIComponent(stored.id)}`} className="flex min-h-16 items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-muted/50">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-surface-muted text-brand-text">
                    <Icon.Credential className="size-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{stored.credential.credentialSubject.achievement.title}</span>
                    <span className="block truncate text-xs text-fg-muted">
                      {stored.credential.credentialSubject.name} · {stored.credential.issuer.name} · {formatDate(stored.storedAt)}
                    </span>
                  </span>
                  <VerificationStateBadge state={state} size="sm" />
                </Link>
              </li>
            ))}
            {snap.recent.length === 0 ? <li className="px-5 py-6 text-sm text-fg-muted">No credentials yet.</li> : null}
          </ul>
        </section>

        <section aria-labelledby="issuers-title" className="rounded-lg border border-border bg-surface-raised">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 id="issuers-title" className="font-medium">Issuer directory</h2>
            <Link href="/app/issuers" className="inline-flex min-h-11 items-center text-sm font-medium text-brand-text hover:underline">
              Manage
            </Link>
          </div>
          <ul className="divide-y divide-border">
            {snap.issuers.map((i) => (
              <li key={i.thumbprint} className="flex items-center justify-between gap-3 px-5 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{i.name}</span>
                  <span className="block digest text-fg-muted">{i.thumbprint.slice(0, 12)}…</span>
                </span>
                <span className={`shrink-0 text-xs font-semibold ${TRUST_CLS[i.trust] ?? "text-fg-muted"}`}>
                  ● {TRUST_LABEL[i.trust as keyof typeof TRUST_LABEL] ?? i.trust}
                </span>
              </li>
            ))}
            {snap.issuers.length === 0 ? <li className="px-5 py-6 text-sm text-fg-muted">No issuers yet.</li> : null}
          </ul>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_1.4fr]">
        <section>
          <h2 className="font-medium">Quick actions</h2>
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1">
            {[
              { href: "/app/verify", label: "Verify a document", hint: "Package, reference or synthetic PDF", icon: Icon.Verify },
              { href: "/app/bulk-verify", label: "Batch verification", hint: "Many ids or JSON at once", icon: Icon.Bulk },
              { href: "/app/bulk-issue", label: "Bulk issuance (CSV)", hint: "Issue many credentials in one go", icon: Icon.Issue },
              { href: "/app/issuers", label: "Manage trusted issuers", hint: "Trust, suspend, export or import", icon: Icon.Issuers },
            ].map((q) => (
              <li key={q.href}>
                <Link href={q.href} className="flex min-h-14 items-center gap-3 rounded-lg border border-border bg-surface-raised px-4 py-2 transition-colors hover:border-brand/50">
                  <q.icon className="size-5 shrink-0 text-brand-text" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{q.label}</span>
                    <span className="block text-xs text-fg-muted">{q.hint}</span>
                  </span>
                  <Icon.ChevronRight className="size-4 text-fg-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Activity</h2>
            <div className="flex gap-2">
              <button type="button" onClick={refresh} className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-brand-text hover:bg-surface-muted">
                Refresh
              </button>
              <Link href="/app/activity" className="inline-flex min-h-11 items-center text-sm font-medium text-brand-text hover:underline">
                View all
              </Link>
            </div>
          </div>
          <ol className="relative mt-3 border-l border-border pl-5">
            {snap.activity.map((a) => (
              <li key={a.id} className="relative pb-4">
                <span aria-hidden="true" className="absolute -left-[1.6rem] top-1.5 size-2.5 rounded-full border-2 border-surface bg-brand" />
                <p className="text-sm">
                  <span className="font-medium">{a.summary}</span>
                </p>
                <p className="digest text-fg-subtle">
                  <time dateTime={a.at}>{formatDate(a.at)}</time> · {a.at.slice(11, 16)} UTC · {a.actor}
                </p>
              </li>
            ))}
            {snap.activity.length === 0 ? <li className="text-sm text-fg-muted">No activity yet.</li> : null}
          </ol>
        </section>
      </div>
    </div>
  );
}
