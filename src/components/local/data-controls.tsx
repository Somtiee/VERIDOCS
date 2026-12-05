"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { deleteAllLocalData, inventory, seedDemoData } from "@/services/demo";
import { errMsg, useLocal } from "./use-local";

const LABELS: Record<string, string> = {
  organizations: "Organisations",
  issuers: "Issuer keys (public)",
  keys: "Private signing keys (non-extractable)",
  trust: "Trust decisions",
  credentials: "Issued credentials",
  lifecycle: "Signed lifecycle records",
  wallet: "Wallet packages",
  activity: "Activity events",
  commitments: "PrivacyPass commitments (holder salts)",
  policies: "Saved policies",
  statusLists: "Signed status lists",
  notifications: "Notifications",
  holderKeys: "Holder keys (non-extractable)",
  holderBindings: "Holder bindings",
  challenges: "Verifier challenges",
};

/** Data inventory, demo seeding and explicit, complete deletion. */
export function DataControls() {
  const toast = useToast();
  const { data, error, refresh } = useLocal(() => inventory());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const total = data ? Object.values(data).reduce((a, b) => a + b, 0) : 0;

  return (
    <section aria-labelledby="local-data-title" className="rounded-lg border border-border bg-surface-raised p-5 sm:p-6">
      <h2 id="local-data-title" className="font-display text-lg font-medium">Local data (IndexedDB)</h2>
      <p className="mt-2 max-w-2xl text-sm text-fg-muted">Everything below lives only in this browser. Private keys can be used here but never exported, so deleting them is permanent.</p>
      {error ? <div className="mt-4"><ErrorState title="Local storage is unavailable">{error}</ErrorState></div> : null}
      {data ? (
        <dl className="mt-4 grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border text-sm sm:grid-cols-2" data-testid="data-inventory">
          {Object.entries(data).map(([k, n]) => (
            <div key={k} className="flex justify-between gap-3 bg-surface-raised px-3 py-2">
              <dt>{LABELS[k] ?? k}</dt>
              <dd className="tabular-nums font-medium">{n}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-3">
        <Button
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await seedDemoData();
              toast("Synthetic demo data created and signed");
              refresh();
            } catch (e) {
              toast(errMsg(e), "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          Seed synthetic demo data
        </Button>
        <Button variant="danger" disabled={busy || total === 0} onClick={() => setConfirm(true)} aria-haspopup="dialog">
          Delete all local data
        </Button>
      </div>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete all local VERIDOCS data?"
        description={`This permanently deletes ${total} record(s): organisations, issuer keys (including non-extractable private keys), trust decisions, credentials, lifecycle records, wallet packages, PrivacyPass salts, holder keys, policies, status lists, notifications, activity and preferences. It cannot be undone.`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(false)} autoFocus>Cancel</Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await deleteAllLocalData();
                  toast("All local data deleted");
                } catch (e) {
                  toast(`Deletion failed: ${errMsg(e)}`, "error");
                } finally {
                  setConfirm(false);
                  setBusy(false);
                  refresh();
                  window.dispatchEvent(new Event("veridocs:data-changed"));
                }
              }}
            >
              {busy ? "Deleting…" : "Delete everything"}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-fg-muted">Exported packages and PDFs you downloaded are not affected.</p>
      </Dialog>
    </section>
  );
}
