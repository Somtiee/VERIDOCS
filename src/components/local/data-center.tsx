"use client";

import { FILE_LIMITS, readFileText } from "@/client/read-file";
import Link from "next/link";
import { useState } from "react";
import { setActiveOrg } from "@/client/active-org";
import { notifyOrgsChanged } from "@/components/app-shell/org-switcher";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { storageEstimate } from "@/repositories/db";
import { type BackupPreview, createBackup, inspectBackup, restoreBackup } from "@/services/backup";
import { keyInventory, type KeyInventoryRow } from "@/services/keys";
import { resetGuidedDemo } from "@/services/guided-demo";
import { downloadBytes, errMsg, useLocal } from "./use-local";

const PURPOSE: Record<KeyInventoryRow["purpose"], string> = { "issuer-signing": "Issuer signing key", "issuer-public": "Imported issuer key", holder: "Holder key (PrivacyPass)" };
const STATUS: Record<KeyInventoryRow["status"], string> = { active: "Private key held (non-extractable)", retired: "Private key deleted", "public-only": "Public key only" };
const TRUST: Record<NonNullable<KeyInventoryRow["trust"]>, { label: string; cls: string }> = {
  trusted: { label: "Trusted", cls: "text-state-verified" },
  untrusted: { label: "Not trusted", cls: "text-state-untrusted" },
  suspended: { label: "Suspended", cls: "text-state-revoked" },
};

const fmtBytes = (n?: number) => (n === undefined ? "unknown" : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** Security & Data Center: key inventory, storage, backup/restore and demo reset. Never shows private keys. */
export function DataCenter() {
  const toast = useToast();
  const keys = useLocal(() => keyInventory());
  const storage = useLocal(() => storageEstimate());
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [restoreTrusted, setRestoreTrusted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDemo, setConfirmDemo] = useState(false);

  const refreshAll = () => {
    keys.refresh();
    storage.refresh();
    notifyOrgsChanged();
  };

  return (
    <div className="space-y-6">
      <section aria-labelledby="keys-inv-title" className="rounded-lg border border-border bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="keys-inv-title" className="font-display text-lg font-semibold">
            Key inventory
          </h2>
          <Link href="/app/issuers" className="inline-flex min-h-11 items-center rounded-md px-3 text-sm text-brand-text hover:bg-surface-muted">
            Manage trust registry →
          </Link>
        </div>
        <p className="mt-2 max-w-2xl text-sm text-fg-muted">
          Public fingerprints (RFC 7638 thumbprints) and status only. Private keys are generated non-extractable: they can sign inside this browser but can never be shown, copied, exported or backed up. Deleting one is permanent; rotate by generating a new key.
        </p>
        <div className="mt-4">
          {keys.loading ? (
            <LoadingState label="Loading key inventory" />
          ) : keys.error ? (
            <ErrorState title="Key inventory unavailable">{keys.error}</ErrorState>
          ) : !keys.data?.rows.length ? (
            <EmptyState title="No keys yet" icon={<Icon.Key className="size-6" />}>
              Create an organisation and generate an issuer key, or create a holder key in PrivacyPass.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-surface-raised" aria-label="Keys">
              {keys.data.rows.map((k) => (
                <li key={`${k.purpose}-${k.thumbprint}`} className="grid min-w-0 grid-cols-1 gap-1 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:gap-4">
                  <div className="min-w-0">
                    <p className="font-medium [overflow-wrap:anywhere]">{k.label}</p>
                    <p className="digest text-fg-muted [overflow-wrap:anywhere]">{k.thumbprint}</p>
                    <p className="mt-1 text-xs text-fg-muted">
                      {PURPOSE[k.purpose]} · P-256 · created {k.createdAt.slice(0, 10)}
                      {k.organization ? ` · ${k.organization}` : ""}
                      {k.bindings !== undefined ? ` · ${k.bindings} binding(s)` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-sm md:justify-end">
                    <span className="text-fg-muted">{STATUS[k.status]}</span>
                    {k.trust ? <span className={`font-semibold ${TRUST[k.trust].cls}`}>● {TRUST[k.trust].label}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="storage-title" className="rounded-lg border border-border bg-surface p-5 sm:p-6">
        <h2 id="storage-title" className="font-display text-lg font-semibold">
          Storage, backup and restore
        </h2>
        <p className="mt-2 text-sm text-fg-muted">
          Browser storage used by this site: <strong className="text-fg">{storage.data ? fmtBytes(storage.data.usage) : "…"}</strong>
          {storage.data?.quota ? ` of about ${fmtBytes(storage.data.quota)} available` : ""}
          {storage.data?.persisted === false ? " · the browser may clear it under storage pressure" : ""}. Figures come from the browser&apos;s own estimate.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="min-w-0 rounded-lg border border-border bg-surface-raised p-4">
            <h3 className="font-medium">Export a backup</h3>
            <p className="mt-1 text-sm text-fg-muted">One JSON file with organisations, public keys, trust decisions, credentials, lifecycle, wallet, PrivacyPass data, policies, status lists, notifications and activity, plus a SHA-256 integrity digest. Private keys are never included.</p>
            <Button
              className="mt-3"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const b = await createBackup();
                  downloadBytes(b.filename, new TextEncoder().encode(b.json), "application/json");
                  toast(`Backup exported${b.skippedCorrupted ? ` (${b.skippedCorrupted} corrupted record(s) skipped)` : ""}`);
                } catch (e) {
                  toast(errMsg(e), "error");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Icon.Download className="size-4" /> Export backup
            </Button>
          </div>
          <div className="min-w-0 rounded-lg border border-border bg-surface-raised p-4">
            <h3 className="font-medium">Restore from a backup</h3>
            <p className="mt-1 text-sm text-fg-muted">The whole file is validated first; if anything is invalid or tampered with, nothing is written.</p>
            <label htmlFor="backup-file" className="mt-3 block text-sm font-medium">
              Backup file (.json)
            </label>
            <input
              id="backup-file"
              type="file"
              accept=".json,application/json"
              className="mt-1 block w-full min-w-0 text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:border-border-strong file:bg-surface file:px-3 file:text-sm"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                setPreview(null);
                setRestoreError(null);
                setRestoreTrusted(false);
                if (!f) return;
                try {
                  setPreview(await inspectBackup(await readFileText(f, FILE_LIMITS.backup)));
                } catch (err) {
                  setRestoreError(errMsg(err));
                }
              }}
            />
            {restoreError ? (
              <div className="mt-3">
                <ErrorState title="Backup rejected — nothing was changed">{restoreError}</ErrorState>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section aria-labelledby="demo-reset-title" className="rounded-lg border border-border bg-surface p-5 sm:p-6">
        <h2 id="demo-reset-title" className="font-display text-lg font-semibold">
          Guided demo workspace
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-fg-muted">The guided demo at /demo works in its own fictional organisation. Resetting deletes only that workspace (its keys, credentials, policies and activity); your other data is untouched.</p>
        <Button className="mt-3" variant="secondary" disabled={busy} onClick={() => setConfirmDemo(true)} aria-haspopup="dialog">
          Reset guided demo
        </Button>
      </section>

      <section aria-labelledby="sec-title" className="rounded-lg border border-border bg-surface p-5 sm:p-6">
        <h2 id="sec-title" className="font-display text-lg font-semibold">
          Security, privacy and limitations
        </h2>
        <ul className="mt-3 grid grid-cols-1 gap-3 text-sm text-fg-muted md:grid-cols-2">
          <li className="rounded-lg border border-border p-3"><strong className="text-fg">Local only.</strong> Records live in this browser&apos;s IndexedDB. Nothing is uploaded; there is no server account or sync.</li>
          <li className="rounded-lg border border-border p-3"><strong className="text-fg">Not a security boundary.</strong> Anyone with access to this browser profile can read local records. Organisations are a view filter, not tenants.</li>
          <li className="rounded-lg border border-border p-3"><strong className="text-fg">Keys.</strong> ECDSA P-256 via Web Crypto, generated non-extractable. Losing the browser profile loses the private keys.</li>
          <li className="rounded-lg border border-border p-3"><strong className="text-fg">Synthetic data only.</strong> Fictional institutions on .example domains. Do not enter real personal or identity data.</li>
          <li className="rounded-lg border border-border p-3"><strong className="text-fg">Replay detection is local.</strong> A PrivacyPass challenge is marked used in this browser only; another verifier cannot see it.</li>
          <li className="rounded-lg border border-border p-3"><strong className="text-fg">Backups are not encrypted or signed.</strong> The digest detects accidental damage, not deliberate edits by someone who recomputes it.</li>
        </ul>
        <p className="mt-3 text-sm">
          <Link href="/security" className="text-brand-text underline-offset-4 hover:underline">Security model</Link> ·{" "}
          <Link href="/privacy" className="text-brand-text underline-offset-4 hover:underline">Privacy</Link> ·{" "}
          <Link href="/docs/limitations" className="text-brand-text underline-offset-4 hover:underline">Known limitations</Link>
        </p>
      </section>

      <Dialog
        open={!!preview}
        onClose={() => setPreview(null)}
        title="Restore this backup?"
        description={preview ? `Created ${new Date(preview.createdAt).toLocaleString()} · database v${preview.dbVersion}. Validated: every record passed its schema and the integrity digest matches.` : undefined}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPreview(null)}>
              Cancel
            </Button>
            <Button
              variant={mode === "replace" ? "danger" : "primary"}
              disabled={busy}
              onClick={async () => {
                if (!preview) return;
                setBusy(true);
                try {
                  const r = await restoreBackup(preview, mode, new Date(), { restoreTrusted });
                  setPreview(null);
                  setActiveOrg(null);
                  toast(`Restored: ${r.written} record(s) written${r.skipped ? `, ${r.skipped} existing kept` : ""}`);
                  refreshAll();
                } catch (e) {
                  setRestoreError(`${errMsg(e)} Nothing was changed.`);
                  setPreview(null);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {mode === "replace" ? "Replace local data" : "Merge into local data"}
            </Button>
          </div>
        }
      >
        {preview ? (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border">
              {Object.entries(preview.counts).map(([k, n]) => (
                <div key={k} className="flex justify-between gap-2 bg-surface-raised px-3 py-2">
                  <dt className="truncate">{k}</dt>
                  <dd className="tabular-nums font-medium">{n}</dd>
                </div>
              ))}
            </dl>
            <fieldset className="min-w-0 space-y-2">
              <legend className="font-medium">How to restore</legend>
              <label className="flex items-start gap-3">
                <input type="radio" name="restore-mode" className="mt-1 size-4 accent-[var(--brand)]" checked={mode === "merge"} onChange={() => setMode("merge")} />
                <span>Merge — add records that are not already here; keep everything existing.</span>
              </label>
              <label className="flex items-start gap-3">
                <input type="radio" name="restore-mode" className="mt-1 size-4 accent-[var(--brand)]" checked={mode === "replace"} onChange={() => setMode("replace")} />
                <span>Replace — delete current records first (private keys in this browser are kept), then restore. Cannot be undone.</span>
              </label>
            </fieldset>
            {preview.trustedCount ? (
              <div className="rounded-md border border-border bg-surface p-3">
                <label className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1 size-4 shrink-0 accent-[var(--brand)]" checked={restoreTrusted} onChange={(e) => setRestoreTrusted(e.target.checked)} />
                  <span>
                    <span className="font-medium">Also restore {preview.trustedCount} “trusted” decision(s)</span>
                    <span className="mt-1 block text-fg-muted">
                      Only tick this for a backup you made yourself. A backup is not signed, so anyone can write one. If you leave this unticked, those issuers are restored as “not trusted” and you can trust them again in the issuer directory.
                    </span>
                  </span>
                </label>
              </div>
            ) : null}
            <p className="text-fg-muted">Backups carry no private keys: restored local issuers can verify their credentials but cannot sign new ones unless their key is still in this browser.</p>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={confirmDemo}
        onClose={() => setConfirmDemo(false)}
        title="Reset the guided demo workspace?"
        description="Deletes the demo workspace organisation and everything it created. Other data is not touched. This cannot be undone."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDemo(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                setConfirmDemo(false);
                try {
                  const n = await resetGuidedDemo();
                  toast(n ? "Guided demo workspace reset" : "There was no guided demo workspace to reset");
                  refreshAll();
                } catch (e) {
                  toast(errMsg(e), "error");
                }
              }}
            >
              Reset demo
            </Button>
          </div>
        }
      >
        <p className="text-sm text-fg-muted">You can run the guided demo again afterwards; it creates a fresh workspace.</p>
      </Dialog>
    </div>
  );
}
