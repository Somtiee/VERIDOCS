"use client";

import { FILE_LIMITS, readFileText } from "@/client/read-file";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { formatDate } from "@/components/ui/layout";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { downloadJson } from "@/components/verification/use-scenario-verification";
import { packageFilename } from "@/services/issuance";
import { verifyPackage, type VerificationReport } from "@/services/verify";
import { importPackageText, listWallet, removeFromWallet } from "@/services/wallet";
import type { WalletEntry } from "@/repositories/db";
import { ReportPanel } from "./report-panel";
import { errMsg, useLocal } from "./use-local";

/** Holder wallet backed by IndexedDB. Every card is verified with the real engine. */
export function WalletView() {
  const fileId = useId();
  const toast = useToast();
  const { data, error, loading, refresh } = useLocal(async () => {
    const w = await listWallet();
    const rows: { w: WalletEntry; r: VerificationReport }[] = [];
    for (const e of w.items) rows.push({ w: e, r: await verifyPackage(e.package, e.package.credential) });
    return { rows, corrupted: w.corrupted.length };
  });
  const [open, setOpen] = useState<{ w: WalletEntry; r: VerificationReport } | null>(null);
  const [confirm, setConfirm] = useState<WalletEntry | null>(null);

  if (loading) return <LoadingState label="Loading wallet" />;
  if (error) return <ErrorState title="Local storage is unavailable">{error}</ErrorState>;

  return (
    <div className="space-y-4">
      <label htmlFor={fileId} className="flex min-h-20 cursor-pointer items-center justify-center gap-3 rounded-lg border-2 border-dashed border-border-strong bg-surface px-4 text-center hover:bg-surface-muted">
        <Icon.Upload className="size-5 text-brand-text" />
        <span className="font-medium">Import a signed package into the wallet</span>
        <input
          id={fileId}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              await importPackageText(await readFileText(f, FILE_LIMITS.package));
              toast("Package added to the wallet");
              refresh();
            } catch (err) {
              toast(errMsg(err), "error");
            }
            e.target.value = "";
          }}
        />
      </label>
      {data!.corrupted ? <ErrorState title="Corrupted wallet records">{data!.corrupted} record(s) failed validation and are hidden.</ErrorState> : null}
      {data!.rows.length === 0 ? (
        <EmptyState title="Your wallet is empty" icon={<Icon.Wallet className="size-6" />}>
          Add credentials from the issuance screen or import a .veridocs.json package.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Wallet credentials">
          {data!.rows.map(({ w, r }) => {
            const c = w.package.credential;
            return (
              <li key={w.credentialId} className="relative flex flex-col overflow-hidden rounded-lg border border-border bg-surface-raised p-5 shadow-sm">
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-brand" />
                <p className="text-xs text-fg-muted">{c.issuer.name}</p>
                <button type="button" onClick={() => setOpen({ w, r })} className="mt-2 text-left font-display text-xl font-medium leading-snug hover:text-brand-text">
                  {c.credentialSubject.achievement.title}
                </button>
                <p className="mt-1 text-sm text-fg-muted">
                  {c.credentialSubject.name} · added {formatDate(w.addedAt)}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <VerificationStateBadge state={r.state} size="sm" />
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => downloadJson(packageFilename(w.package), w.package)}>Export</Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(w)}>Remove</Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={!!open} onClose={() => setOpen(null)} title={open?.w.package.credential.credentialSubject.achievement.title ?? "Credential"} variant="sheet">
        {open ? <ReportPanel report={open.r} /> : null}
      </Dialog>
      <Dialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Remove from wallet?"
        description="Deletes this browser's copy of the package. Export it first if you need it."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(null)} autoFocus>Cancel</Button>
            <Button variant="danger" onClick={async () => { const target = confirm; if (!target) return; await removeFromWallet(target.credentialId); setConfirm(null); toast("Removed from wallet"); refresh(); }}>Remove</Button>
          </div>
        }
      >
        <p className="text-sm text-fg-muted">The issuer&apos;s records are not affected.</p>
      </Dialog>
    </div>
  );
}
