"use client";

import { useState } from "react";
import { setActiveOrg, useActiveOrg } from "@/client/active-org";
import { notifyOrgsChanged } from "@/components/app-shell/org-switcher";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import type { Organization } from "@/repositories/db";
import { createIssuer, createOrganization } from "@/services/issuers";
import { deleteOrganization, deletionImpact, exportOrganization, type OrgSummary, organizationSummaries, updateOrganization } from "@/services/organizations";
import { downloadBytes, errMsg, useLocal } from "./use-local";

const field = "mt-1 h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface-raised px-3 text-base sm:text-sm";
const KIND_LABEL: Record<Organization["kind"], string> = { university: "University", training: "Training institution", "professional-body": "Professional association", employer: "Employer" };

/** Create, edit, switch, export and safely delete fictional organisations. */
export function OrganizationsAdmin() {
  const toast = useToast();
  const active = useActiveOrg();
  const { data, error, loading, refresh } = useLocal(() => organizationSummaries());
  const [editing, setEditing] = useState<OrgSummary | "new" | null>(null);
  const [deleting, setDeleting] = useState<{ org: OrgSummary; impact: Awaited<ReturnType<typeof deletionImpact>> } | null>(null);
  const [busy, setBusy] = useState(false);

  const changed = () => {
    refresh();
    notifyOrgsChanged();
  };

  if (loading) return <LoadingState label="Loading organisations" />;
  if (error) return <ErrorState title="Local storage is unavailable">{error}</ErrorState>;
  const orgs = data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-surface-raised p-4 text-sm text-fg-muted">
        <p className="flex items-start gap-2">
          <Icon.Info className="mt-0.5 size-4 shrink-0 text-brand-text" />
          <span>
            All organisations live in this browser&apos;s single local database. Switching organisation filters what you see; it is a convenience, <strong className="text-fg">not an access-control or multi-tenant security boundary</strong>. Anyone using this browser profile can see every organisation.
          </span>
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setEditing("new")} aria-haspopup="dialog">
          <Icon.Issue className="size-4" /> New organisation
        </Button>
      </div>
      {data?.corrupted ? <ErrorState title="Some organisation records are corrupted">{data.corrupted} record(s) failed validation and are ignored.</ErrorState> : null}

      {orgs.length === 0 ? (
        <EmptyState title="No organisations yet" icon={<Icon.Building className="size-6" />}>
          Create a fictional organisation with a reserved .example domain, or load the synthetic demo data from Settings.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {orgs.map((o) => {
            const isActive = active === o.id;
            return (
              <li key={o.id} className={`flex min-w-0 flex-col gap-3 rounded-lg border bg-surface-raised p-4 ${isActive ? "border-brand" : "border-border"}`}>
                <div className="flex min-w-0 items-start gap-3">
                  <Icon.Building className="mt-0.5 size-5 shrink-0 text-brand-text" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium [overflow-wrap:anywhere]">{o.name}</p>
                    <p className="digest text-fg-muted [overflow-wrap:anywhere]">
                      {o.domain} · {KIND_LABEL[o.kind]}
                      {o.workspace === "demo" ? " · guided demo workspace" : ""}
                    </p>
                    <p className="mt-1 text-sm text-fg-muted">
                      {o.issuers} key{o.issuers === 1 ? "" : "s"} · {o.credentials} credential{o.credentials === 1 ? "" : "s"} · {o.policies} polic{o.policies === 1 ? "y" : "ies"}
                    </p>
                  </div>
                  {isActive ? <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-text">Active</span> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant={isActive ? "secondary" : "primary"} onClick={() => setActiveOrg(isActive ? null : o.id)}>
                    {isActive ? "Show all organisations" : "Switch to"}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(o)} aria-haspopup="dialog">
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await createIssuer(o);
                        toast("New P-256 key generated (not trusted yet)");
                        changed();
                      } catch (e) {
                        toast(errMsg(e), "error");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Generate key
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      try {
                        const x = await exportOrganization(o.id);
                        downloadBytes(x.filename, new TextEncoder().encode(x.json), "application/json");
                        toast(`Exported ${x.counts.credentials} credential(s) — public data only`);
                      } catch (e) {
                        toast(errMsg(e), "error");
                      }
                    }}
                  >
                    <Icon.Download className="size-4" /> Export
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-haspopup="dialog"
                    onClick={async () => {
                      try {
                        setDeleting({ org: o, impact: await deletionImpact(o.id) });
                      } catch (e) {
                        toast(errMsg(e), "error");
                      }
                    }}
                  >
                    <Icon.Trash className="size-4" /> Delete
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <OrgFormDialog
        target={editing}
        onClose={() => setEditing(null)}
        onSaved={(o, created) => {
          setEditing(null);
          toast(created ? `${o.name} created` : `${o.name} updated`);
          changed();
        }}
      />

      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={deleting ? `Delete ${deleting.org.name}?` : "Delete organisation"}
        description="This permanently removes the organisation from this browser. It cannot be undone."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={async () => {
                if (!deleting) return;
                const target = deleting.org;
                setBusy(true);
                try {
                  await deleteOrganization(target.id);
                  if (active === target.id) setActiveOrg(null);
                  setDeleting(null);
                  toast(`${target.name} deleted`);
                  changed();
                } catch (e) {
                  toast(errMsg(e), "error");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Delete permanently
            </Button>
          </div>
        }
      >
        {deleting ? (
          <div className="space-y-3 text-sm">
            <p>Everything that belongs to this organisation is deleted together, in one step:</p>
            <ul className="list-disc space-y-1 pl-5 text-fg-muted">
              <li>{deleting.impact.issuers} issuer key(s), including their private signing keys (credentials can no longer be issued with them)</li>
              <li>{deleting.impact.credentials} credential(s), their lifecycle records, wallet copies and PrivacyPass commitments</li>
              <li>{deleting.impact.policies} saved polic{deleting.impact.policies === 1 ? "y" : "ies"}, its trust decisions, status lists, notifications and activity</li>
            </ul>
            <p className="text-fg-muted">Copies already shared with holders or verifiers are not affected. Export the organisation first if you may need its data.</p>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

function OrgFormDialog({ target, onClose, onSaved }: { target: OrgSummary | "new" | null; onClose: () => void; onSaved: (o: Organization, created: boolean) => void }) {
  const [error, setError] = useState<string | null>(null);
  const isNew = target === "new";
  const org = target && target !== "new" ? target : null;
  return (
    <Dialog open={!!target} onClose={onClose} title={isNew ? "New fictional organisation" : "Edit organisation"} description="Use a fictional name and a reserved .example domain. “(fictional)” is added to the name automatically.">
      <form
        key={org?.id ?? "new"}
        className="space-y-4"
        onSubmit={async (ev) => {
          ev.preventDefault();
          const f = new FormData(ev.currentTarget);
          const input = { name: String(f.get("name")), domain: String(f.get("domain")), kind: f.get("kind") as Organization["kind"] };
          try {
            const saved = org ? await updateOrganization(org.id, input) : await createOrganization(input);
            setError(null);
            onSaved(saved, !org);
          } catch (e) {
            setError(errMsg(e).includes("example") ? "Use a reserved .example domain, e.g. riverside-college.example" : errMsg(e));
          }
        }}
      >
        <label className="block text-sm font-medium">
          Name
          <input name="name" required maxLength={120} defaultValue={org?.name.replace(/\s*\(fictional\)$/, "") ?? ""} className={field} placeholder="Riverside College" />
        </label>
        <label className="block text-sm font-medium">
          Domain
          <input name="domain" required maxLength={120} defaultValue={org?.domain ?? ""} className={`${field} font-mono`} placeholder="riverside-college.example" />
        </label>
        {org ? <p className="text-xs text-fg-muted">Changing the domain does not change issuer ids already inside signed credentials or keys.</p> : null}
        <label className="block text-sm font-medium">
          Type
          <select name="kind" className={field} defaultValue={org?.kind ?? "university"}>
            {Object.entries(KIND_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {error ? (
          <p role="alert" className="text-sm text-state-invalid">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">{org ? "Save" : "Create"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
