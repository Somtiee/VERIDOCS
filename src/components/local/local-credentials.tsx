"use client";

import { useActiveOrg } from "@/client/active-org";
import { useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { formatDate } from "@/components/ui/layout";
import { Menu } from "@/components/ui/menu";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { downloadJson } from "@/components/verification/use-scenario-verification";
import { templateById } from "@/domain/credential/templates";
import { listCredentials, type StoredCredential } from "@/repositories/db";
import { orgScope } from "@/services/scope";
import { buildPackage, historyOf, packageFilename, renewCredential, revokeCredential } from "@/services/issuance";
import { addPackageToWallet } from "@/services/wallet";
import { verifyCredential, type VerificationReport } from "@/services/verify";
import { ReferenceQr } from "./qr-code";
import { ReportPanel } from "./report-panel";
import { downloadBytes, errMsg, useLocal } from "./use-local";

type Row = { s: StoredCredential; report: VerificationReport };

/** Credentials issued in this browser, each re-verified on load with the real engine. */
export function LocalCredentials() {
  const toast = useToast();
  const orgId = useActiveOrg();
  const { data, error, loading, refresh } = useLocal(async () => {
    const all = await listCredentials();
    const scope = await orgScope(orgId);
    const rows: Row[] = [];
    for (const s of all.items.filter((c) => scope.credential(c)).sort((a, b) => b.storedAt.localeCompare(a.storedAt))) {
      rows.push({ s, report: await verifyCredential({ rawCredential: s.credential, document: s.document }) });
    }
    return { rows, corrupted: all.corrupted.length };
  }, [orgId]);
  const [detail, setDetail] = useState<Row | null>(null);
  const [history, setHistory] = useState<StoredCredential[] | null>(null);
  const [revoke, setRevoke] = useState<StoredCredential | null>(null);
  const [renew, setRenew] = useState<StoredCredential | null>(null);
  const [qr, setQr] = useState<StoredCredential | null>(null);
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<string>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Deep link from the dashboard: /app/credentials#open=<id> opens that record's
  // report once the local rows have loaded. The id stays in the fragment (never
  // sent to a server) and is removed from the address bar afterwards.
  useEffect(() => {
    if (!data) return;
    const m = window.location.hash.match(/^#open=(.+)$/);
    if (!m) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    let id: string;
    try {
      id = decodeURIComponent(m[1]);
    } catch {
      return;
    }
    const row = data.rows.find((r) => r.s.id === id);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time deep-link handling after async load
    if (row) setDetail(row);
    else toast("That credential is not in this view. It may belong to another organisation or have been deleted.", "error");
  }, [data, toast]);

  if (loading) return <LoadingState label="Loading and verifying local credentials" />;
  if (error) return <ErrorState title="Local storage is unavailable">{error}</ErrorState>;
  const { rows, corrupted } = data!;

  const download = async (s: StoredCredential) => {
    const pkg = await buildPackage(s);
    downloadJson(packageFilename(pkg), pkg);
  };

  const filtered = rows.filter(({ s, report }) => {
    const a = s.credential.credentialSubject.achievement;
    const subject = s.credential.credentialSubject.name;
    const q = query.trim().toLowerCase();
    if (q && !`${a.title} ${subject} ${s.credential.issuer.name} ${a.fieldOfStudy ?? ""}`.toLowerCase().includes(q)) return false;
    if (stateFilter !== "all" && report.state !== stateFilter) return false;
    const date = s.storedAt.slice(0, 10);
    if (fromDate && date < fromDate) return false;
    if (toDate && date > toDate) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      {corrupted ? <ErrorState title="Corrupted local records">{corrupted} credential record(s) failed validation and are not shown.</ErrorState> : null}
      {rows.length > 0 ? (
        <div className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-surface-raised p-3 sm:grid-cols-[1.4fr_1fr_auto_auto_auto]" role="search" aria-label="Filter credentials">
          <div className="min-w-0">
            <label htmlFor="cred-search" className="sr-only">Search</label>
            <input
              id="cred-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, holder, issuer, field…"
              className="h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-base sm:text-sm"
            />
          </div>
          <div>
            <label htmlFor="cred-state" className="sr-only">State</label>
            <select id="cred-state" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)} className="h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-base sm:text-sm">
              <option value="all">All states</option>
              <option value="VERIFIED">Verified</option>
              <option value="INVALID">Invalid</option>
              <option value="UNKNOWN">Unknown</option>
              <option value="UNTRUSTED_ISSUER">Untrusted issuer</option>
              <option value="EXPIRED">Expired</option>
              <option value="REVOKED">Revoked</option>
              <option value="INDETERMINATE">Indeterminate</option>
            </select>
          </div>
          <div>
            <label htmlFor="cred-from" className="sr-only">From date</label>
            <input id="cred-from" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-11 w-full rounded-md border border-border-strong bg-surface px-2 text-base sm:text-sm" />
          </div>
          <div>
            <label htmlFor="cred-to" className="sr-only">To date</label>
            <input id="cred-to" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-11 w-full rounded-md border border-border-strong bg-surface px-2 text-base sm:text-sm" />
          </div>
          <p className="self-center whitespace-nowrap text-sm text-fg-muted" aria-live="polite">Showing {filtered.length} of {rows.length}</p>
        </div>
      ) : null}
      {rows.length === 0 ? (
        orgId ? (
          <EmptyState title="No credentials for this organisation" action={<ButtonLink href="/app/issue">Issue a credential</ButtonLink>}>
            Credentials from other organisations are hidden while one is selected. Choose “All organisations” in the switcher to see everything.
          </EmptyState>
        ) : (
          <EmptyState title="No credentials issued in this browser" action={<ButtonLink href="/app/issue">Issue a credential</ButtonLink>}>
            Issued credentials are signed with ECDSA P-256 and stored only in this browser&apos;s IndexedDB.
          </EmptyState>
        )
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No credentials match"
          action={
            <Button variant="secondary" onClick={() => { setQuery(""); setStateFilter("all"); setFromDate(""); setToDate(""); }}>
              Clear filters
            </Button>
          }
        >
          Try a different search, state or date range.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label="Credentials issued in this browser">
          {filtered.map(({ s, report }) => {
            const a = s.credential.credentialSubject.achievement;
            return (
              <li key={s.id} className="flex flex-col gap-3 rounded-lg border border-border bg-surface-raised p-4" data-credential-id={s.id}>
                <div className="flex items-start gap-3">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-surface-muted text-brand-text">
                    <Icon.Credential className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => setDetail({ s, report })} className="text-left font-medium hover:text-brand-text hover:underline">
                      {a.title}
                    </button>
                    <p className="text-sm text-fg-muted">
                      {s.credential.credentialSubject.name} · {templateById(s.template).label} · v{s.credential.version}
                    </p>
                    <p className="text-xs text-fg-muted">
                      {s.credential.issuer.name} · issued {formatDate(s.credential.proof.created)}
                      {s.credential.validUntil ? ` · until ${formatDate(s.credential.validUntil)}` : ""}
                    </p>
                  </div>
                  <Menu
                    label={`Actions for ${a.title}, ${s.credential.credentialSubject.name}`}
                    align="end"
                    triggerClassName="inline-flex size-11 items-center justify-center rounded-md text-fg-muted hover:bg-surface-muted hover:text-fg"
                    trigger={<span aria-hidden="true" className="text-lg leading-none">⋯</span>}
                    items={[
                      { label: "View verification", onSelect: () => setDetail({ s, report }) },
                      { label: "Download signed package", onSelect: () => void download(s) },
                      { label: "Download PDF", disabled: !s.document, onSelect: () => s.document && downloadBytes(s.documentFilename ?? "credential.pdf", s.document, "application/pdf") },
                      { label: "Show QR reference", onSelect: () => setQr(s) },
                      { label: "Version history", onSelect: async () => setHistory(await historyOf(s.id)) },
                      { label: "Add to wallet", onSelect: async () => { try { await addPackageToWallet(await buildPackage(s)); toast("Added to wallet"); } catch (e) { toast(errMsg(e), "error"); } } },
                      { label: "Renew (new version)", disabled: !!report.lifecycle.renewal || report.state === "REVOKED", onSelect: () => setRenew(s) },
                      { label: "Revoke", disabled: !!report.lifecycle.revocation, onSelect: () => setRevoke(s) },
                    ]}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <VerificationStateBadge state={report.state} size="sm" />
                  {report.lifecycle.renewal ? <span className="rounded-sm bg-surface-muted px-1.5 text-xs">Superseded</span> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!detail} onClose={() => setDetail(null)} title={detail?.s.credential.credentialSubject.achievement.title ?? "Credential"} variant="sheet">
        {detail ? <ReportPanel report={detail.report} /> : null}
      </Dialog>

      <Dialog open={!!qr} onClose={() => setQr(null)} title="QR reference" description="Opaque reference only: no names, grades or identifiers.">
        {qr ? (
          <div className="flex justify-center">
            <ReferenceQr reference={qr.reference} size={200} />
          </div>
        ) : null}
      </Dialog>

      <Dialog open={!!history} onClose={() => setHistory(null)} title="Version history" variant="sheet">
        <ol className="space-y-3">
          {history?.map((h) => (
            <li key={h.id} className="rounded-md border border-border p-3">
              <p className="font-medium">Version {h.credential.version}</p>
              <p className="digest text-fg-muted">{h.id}</p>
              <p className="text-xs text-fg-muted">
                Issued {formatDate(h.credential.proof.created)}
                {h.credential.previousVersion ? ` · replaces ${h.credential.previousVersion.slice(-8)}` : ""}
              </p>
            </li>
          ))}
        </ol>
      </Dialog>

      <Dialog
        open={!!revoke}
        onClose={() => setRevoke(null)}
        title="Revoke this credential?"
        description="Signs a revocation record with the issuer key. Verifiers who receive the record will see Revoked. This cannot be undone."
      >
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const reason = String(new FormData(e.currentTarget).get("reason") ?? "");
            try {
              const target = revoke;
              if (!target) return;
              await revokeCredential(target.id, reason);
              toast("Revocation signed and recorded");
              setRevoke(null);
              refresh();
            } catch (err) {
              toast(errMsg(err), "error");
            }
          }}
        >
          <label className="block text-sm font-medium">
            Reason
            <input name="reason" required maxLength={200} className="mt-1 h-11 w-full rounded-md border border-border-strong bg-surface-raised px-3 text-base sm:text-sm" placeholder="Issued in error (demo)" />
          </label>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="ghost" onClick={() => setRevoke(null)}>Cancel</Button>
            <Button type="submit" variant="danger">Sign revocation</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={!!renew} onClose={() => setRenew(null)} title="Renew as a new version" description="Issues version n+1 linked to this one and signs a renewal record. The old version stays valid but is marked superseded.">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const until = String(new FormData(e.currentTarget).get("until") ?? "");
            try {
              const target = renew;
              if (!target) return;
              await renewCredential(target.id, { validUntil: until || undefined });
              toast("New version issued and linked");
              setRenew(null);
              refresh();
            } catch (err) {
              toast(errMsg(err), "error");
            }
          }}
        >
          <label className="block text-sm font-medium">
            New valid-until date (optional)
            <input name="until" type="date" className="mt-1 h-11 w-full rounded-md border border-border-strong bg-surface-raised px-3 text-sm" />
          </label>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="ghost" onClick={() => setRenew(null)}>Cancel</Button>
            <Button type="submit">Issue new version</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
